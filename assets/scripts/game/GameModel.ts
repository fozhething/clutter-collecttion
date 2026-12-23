import { ConfigLoader, LevelConfig, OrderConfig } from '../core/ConfigLoader';
import { EventManager, GameEvent } from '../core/EventManager';
import { UserData } from '../core/UserData';

/** 本局运行状态 */
export type GameStatus = 'idle' | 'playing' | 'win' | 'fail';

/** 激活订单槽中的订单运行数据 */
export interface ActiveOrderState {
    type: string;
    targetCount: number;
    collectedCount: number;
    completed: boolean;
}

/** 兼容旧命名（Part1Item 可使用任一） */
export type OrderState = ActiveOrderState;

/** 暂存篮中的物品 */
export interface BasketSlotItem {
    instanceId: string;
    type: string;
    assetId: string;
}

/** 棋盘上的剩余物品 */
export interface BoardItemState {
    instanceId: string;
    type: string;
    assetId: string;
}

/** 一次场景物品点击的规则判定结果 */
export interface SceneClickResult {
    target: 'order' | 'basket' | 'blocked' | 'invalid';
    /** order=订单槽下标(0..2)；basket=暂存槽下标(0..6)；其它 -1 */
    slotIndex: number;
}

/**
 * 关卡核心状态机（原版槽位模型）：
 * 待补位订单队列 + 3 个激活订单槽 + 可解锁订单/暂存槽 + 暂存篮，事件驱动。
 * 使用普通 TypeScript 编写（不依赖 cc）。
 */
export class GameModel {
    public static readonly MAX_BASKET_SLOTS = 7;
    public static readonly MAX_ACTIVE_ORDERS = 3;

    public levelId = 0;
    public levelName = '';
    public levelConfig: LevelConfig | null = null;
    public status: GameStatus = 'idle';

    /** 本关全部订单（原始顺序） */
    public allOrders: OrderConfig[] = [];
    /** 下一个待补位的订单索引 */
    public nextOrderIndex = 0;
    /** 当前展示中的订单槽（最多 3 个，固定数组） */
    public activeOrders: (ActiveOrderState | null)[] = [null, null, null];
    public unlockedOrderSlots = 2;

    /** 暂存篮槽位（最多 7 个，默认解锁前 5 个） */
    public basketItems: BasketSlotItem[] = [];
    public unlockedBasketSlots = 5;

    /** 棋盘剩余物品（按配置顺序） */
    public boardItems: BoardItemState[] = [];
    public remainingSceneItems = 0;

    /** 计时与星级阈值（秒） */
    public elapsedSeconds = 0;
    public threeStarTime = 90;
    public twoStarTime = 150;

    public isPaused = false;
    public isSettled = false;
    public reviveCount = 0;

    /**
     * 根据归一化配置初始化本局数据。
     * 每次进关都会重新创建所有可变对象，保证不叠加、不残留上一关数据。
     */
    public initLevel(config: LevelConfig): void {
        if (!config) {
            throw new Error('[GameModel] initLevel 需要有效的关卡配置');
        }

        this.levelId = config.levelId;
        this.levelName = config.levelName;
        this.levelConfig = config;

        this.allOrders = (config.orders || []).map((order) => ({
            type: order.type,
            count: order.count,
        }));
        this.nextOrderIndex = 0;
        this.activeOrders = [null, null, null];
        this.unlockedOrderSlots = 2;

        this.basketItems = [];
        this.unlockedBasketSlots = 5;

        this.boardItems = (config.content || []).map((item) => ({
            instanceId: item.instanceId,
            type: item.type,
            assetId: item.assetId,
        }));
        this.remainingSceneItems = this.boardItems.length;

        const n = this.boardItems.length;
        this.threeStarTime = Math.max(90, Math.round(n * 2.2));
        this.twoStarTime = Math.max(150, Math.round(n * 3.5));

        this.elapsedSeconds = 0;
        this.isPaused = false;
        this.isSettled = false;
        this.reviveCount = 0;
        this.status = 'playing';

        for (let i = 0; i < this.unlockedOrderSlots; i++) {
            this.fillOrderSlot(i);
        }

        EventManager.instance.emit(GameEvent.LEVEL_INIT_DONE, this);
    }

    /** 每帧推进计时：仅在进行中、未暂停、未结算且 dt 为正数时累加 */
    public tick(dt: number): void {
        if (this.status !== 'playing' || this.isPaused || this.isSettled) return;
        if (dt <= 0) return;
        this.elapsedSeconds += dt;
    }

    /** 按当前用时计算星级：<= 三星阈值 3 星，<= 二星阈值 2 星，否则 1 星 */
    public calculateStars(): number {
        if (this.elapsedSeconds <= this.threeStarTime) return 3;
        if (this.elapsedSeconds <= this.twoStarTime) return 2;
        return 1;
    }

    /** 从待补位队列取下一张订单填入指定槽位；订单用尽时置空并返回 null */
    public fillOrderSlot(slotIndex: number): ActiveOrderState | null {
        if (slotIndex < 0 || slotIndex >= this.activeOrders.length) return null;
        if (this.nextOrderIndex >= this.allOrders.length) {
            this.activeOrders[slotIndex] = null;
            return null;
        }
        const raw = this.allOrders[this.nextOrderIndex++];
        const order: ActiveOrderState = {
            type: raw.type,
            targetCount: raw.count,
            collectedCount: 0,
            completed: false,
        };
        this.activeOrders[slotIndex] = order;
        return order;
    }

    /** 查找激活订单中匹配该类型的槽位下标；找不到返回 -1 */
    public findMatchingOrderSlot(type: string): number {
        for (let i = 0; i < this.activeOrders.length; i++) {
            const order = this.activeOrders[i];
            if (order && !order.completed && order.type === type && order.collectedCount < order.targetCount) {
                return i;
            }
        }
        return -1;
    }

    /**
     * 处理场景物品点击的规则唯一入口。
     * 命中激活订单 → 交付；否则 → 暂存篮（放满最后一个已解锁槽立即触发 BASKET_FULL）。
     * 订单完成后的补位与篮子抵扣由 GameLayer 在完成动画结束后调用 fillOrderSlot/flushBasketForOrder。
     */
    public handleSceneItemClick(item: { instanceId: string }): SceneClickResult {
        const invalid: SceneClickResult = { target: 'invalid', slotIndex: -1 };
        if (this.status !== 'playing' || this.isPaused || this.isSettled) {
            return invalid;
        }

        const itemIndex = this.boardItems.findIndex((boardItem) => boardItem.instanceId === item.instanceId);
        if (itemIndex < 0) {
            return invalid;
        }

        const [boardItem] = this.boardItems.splice(itemIndex, 1);
        this.remainingSceneItems = Math.max(0, this.remainingSceneItems - 1);

        const orderSlot = this.findMatchingOrderSlot(boardItem.type);
        if (orderSlot !== -1) {
            const order = this.activeOrders[orderSlot]!;
            order.collectedCount += 1;
            EventManager.instance.emit(GameEvent.ITEM_COLLECTED_TO_ORDER, orderSlot, order, boardItem);
            if (order.collectedCount >= order.targetCount) {
                order.completed = true;
                EventManager.instance.emit(GameEvent.ORDER_COMPLETED, orderSlot, order);
            }
            return { target: 'order', slotIndex: orderSlot };
        }

        if (this.basketItems.length >= this.unlockedBasketSlots) {
            this.boardItems.push(boardItem);
            this.remainingSceneItems += 1;
            return { target: 'blocked', slotIndex: -1 };
        }

        this.basketItems.push({
            instanceId: boardItem.instanceId,
            type: boardItem.type,
            assetId: boardItem.assetId,
        });
        const basketIndex = this.basketItems.length - 1;
        EventManager.instance.emit(GameEvent.ITEM_ADDED_TO_BASKET, basketIndex, boardItem);
        if (this.basketItems.length >= this.unlockedBasketSlots) {
            EventManager.instance.emit(GameEvent.BASKET_FULL);
        }
        return { target: 'basket', slotIndex: basketIndex };
    }

    /** 新订单补位后，自动从暂存篮中吸取匹配物品并返回被吸取列表 */
    public flushBasketForOrder(slotIndex: number): BasketSlotItem[] {
        const order = this.activeOrders[slotIndex];
        if (!order || order.completed) return [];

        const matched: BasketSlotItem[] = [];
        const remaining: BasketSlotItem[] = [];
        for (const basketItem of this.basketItems) {
            if (basketItem.type === order.type && order.collectedCount < order.targetCount) {
                order.collectedCount += 1;
                matched.push(basketItem);
            } else {
                remaining.push(basketItem);
            }
        }
        this.basketItems = remaining;

        if (matched.length > 0 && order.collectedCount >= order.targetCount) {
            order.completed = true;
            EventManager.instance.emit(GameEvent.ORDER_COMPLETED, slotIndex, order);
        }
        return matched;
    }

    /** 解锁下一个订单槽并填充/抵扣下一张订单 */
    public unlockOrderSlot(): boolean {
        if (this.unlockedOrderSlots >= GameModel.MAX_ACTIVE_ORDERS) return false;
        this.unlockedOrderSlots += 1;
        const slotIndex = this.unlockedOrderSlots - 1;
        const nextOrder = this.fillOrderSlot(slotIndex);
        if (nextOrder) {
            this.flushBasketForOrder(slotIndex);
        }
        return true;
    }

    /** 解锁下一个暂存篮槽位 */
    public unlockBasketSlot(): boolean {
        if (this.unlockedBasketSlots >= GameModel.MAX_BASKET_SLOTS) return false;
        this.unlockedBasketSlots += 1;
        return true;
    }

    /**
     * 订单磁铁：先消耗暂存篮中同类型物品，再把订单补满并返回还需从场景移除的数量。
     * 场景侧与 boardItems 的对应物品移除由 GameLayer 完成。
     */
    public fillOrderFull(slotIndex: number): { type: string; needFromScene: number } | null {
        const order = this.activeOrders[slotIndex];
        if (!order || order.completed) return null;
        let need = Math.max(0, order.targetCount - order.collectedCount);
        if (need <= 0) return null;

        const remainingBasket: BasketSlotItem[] = [];
        for (const basketItem of this.basketItems) {
            if (need > 0 && basketItem.type === order.type) {
                order.collectedCount += 1;
                need -= 1;
            } else {
                remainingBasket.push(basketItem);
            }
        }
        this.basketItems = remainingBasket;

        const needFromScene = need;
        order.collectedCount = order.targetCount;
        order.completed = true;
        this.remainingSceneItems = Math.max(0, this.remainingSceneItems - needFromScene);
        EventManager.instance.emit(GameEvent.ORDER_COMPLETED, slotIndex, order);
        return { type: order.type, needFromScene };
    }

    /** 所有订单均已发放且激活订单全部完成 */
    public isAllOrdersCompleted(): boolean {
        return (
            this.nextOrderIndex >= this.allOrders.length &&
            this.activeOrders.every((order) => order === null || order.completed)
        );
    }

    /** 结算胜利：记录星级/最佳用时/解锁下一关与相册照片，返回星级；已结算返回 0 */
    public settleWin(): number {
        if (this.isSettled) return 0;
        this.isSettled = true;
        this.status = 'win';
        const stars = this.calculateStars();
        UserData.instance.recordLevelWin(this.levelId, stars, Math.floor(this.elapsedSeconds));
        const photo = ConfigLoader.albumPhotos.find((p) => p.level === this.levelId);
        if (photo) {
            UserData.instance.unlockPhoto(photo.photoId);
        }
        EventManager.instance.emit(GameEvent.LEVEL_WIN, this.levelId, stars, this.elapsedSeconds);
        return stars;
    }

    /** 结算失败：已结算则忽略 */
    public settleFail(reason: string): void {
        if (this.isSettled) return;
        this.isSettled = true;
        this.status = 'fail';
        EventManager.instance.emit(GameEvent.LEVEL_FAIL, reason);
    }

    /** 失败后复活：暂存篮物品退回棋盘并恢复进行中，仅 fail 状态生效 */
    public revive(): BasketSlotItem[] {
        if (this.status !== 'fail') return [];
        this.isSettled = false;
        this.status = 'playing';
        this.reviveCount += 1;
        const returned = [...this.basketItems];
        this.basketItems = [];
        this.remainingSceneItems += returned.length;
        for (const item of returned) {
            this.boardItems.push({
                instanceId: item.instanceId,
                type: item.type,
                assetId: item.assetId,
            });
        }
        EventManager.instance.emit(GameEvent.BASKET_CLEARED);
        EventManager.instance.emit(GameEvent.LEVEL_REVIVE, returned);
        return returned;
    }

    /** 清空暂存篮并把物品退回棋盘（不触发 LEVEL_REVIVE） */
    public clearBasketToBoard(): BasketSlotItem[] {
        if (this.status !== 'playing' || this.isSettled) return [];
        const returned = [...this.basketItems];
        this.basketItems = [];
        this.remainingSceneItems += returned.length;
        for (const item of returned) {
            this.boardItems.push({
                instanceId: item.instanceId,
                type: item.type,
                assetId: item.assetId,
            });
        }
        EventManager.instance.emit(GameEvent.BASKET_CLEARED);
        return returned;
    }

    /** GM 直接通关：标记全部激活订单完成并置 win（isSettled 交由 settleWin 处理） */
    public forceWin(): boolean {
        if (this.status !== 'playing' || this.isPaused || this.isSettled) return false;
        for (const order of this.activeOrders) {
            if (order) {
                order.collectedCount = order.targetCount;
                order.completed = true;
            }
        }
        this.nextOrderIndex = this.allOrders.length;
        this.status = 'win';
        return true;
    }
}
