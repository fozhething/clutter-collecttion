import type { LevelConfig } from '../core/ConfigLoader';

/** 本局运行状态 */
export type GameStatus = 'idle' | 'playing' | 'win' | 'fail';

/** 订单运行数据：目标数量不变，collectedCount 每次进关从 0 开始 */
export interface OrderState {
    type: string;
    targetCount: number;
    collectedCount: number;
}

/** 暂存篮中的物品 */
export interface BasketItemState {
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

/** 一次点击后的规则判定结果 */
export interface ClickResult {
    /** order=交付订单，basket=进暂存篮，none=无效点击或暂存篮已满 */
    target: 'order' | 'basket' | 'none';
    /** 被点击并从棋盘移除的物品；无效点击为 null */
    item: BoardItemState | null;
    /** 本次点击导致完成的订单类型（含自动抵扣带来的连续完成） */
    completedOrderTypes: string[];
    /** 本次点击期间从暂存篮自动取用并交付的物品 */
    consumedFromBasket: BasketItemState[];
    /** 点击后的本局状态 */
    status: GameStatus;
}

/**
 * 本局状态模型：持有订单队列、当前订单、暂存篮、棋盘剩余物品和运行状态。
 * 使用普通 TypeScript 编写（不依赖 cc），所有玩法规则只在这里实现。
 */
export class GameModel {
    public levelId = 0;
    public levelName = '';
    public status: GameStatus = 'idle';

    /** 全部订单队列（可变数据，每次进关重新创建） */
    public orderQueue: OrderState[] = [];
    /** 当前展示的订单槽数量 */
    public activeOrderSlots = 0;
    /** 当前订单（队列第一项） */
    public currentOrder: OrderState | null = null;

    /** 暂存篮容量与已放入的物品 */
    public basketCapacity = 0;
    public basketItems: BasketItemState[] = [];

    /** 棋盘剩余物品（每次进关从配置 content 拷贝，不共享引用） */
    public boardItems: BoardItemState[] = [];

    /** 计时与星级阈值（纯规则数据，不依赖 cc） */
    public elapsedSeconds = 0;
    public threeStarTime = 90;
    public twoStarTime = 150;
    public isPaused = false;
    public isSettled = false;
    public reviveCount = 0;

    /**
     * 根据关卡配置初始化本局数据。
     * 每次进关都会重新创建所有可变对象，保证不叠加、不残留上一关数据。
     */
    public initLevel(config: LevelConfig): void {
        if (!config) {
            throw new Error('[GameModel] initLevel 需要有效的关卡配置');
        }

        this.levelId = config.levelId;
        this.levelName = config.levelName;

        this.orderQueue = (config.orders || []).map((order) => ({
            type: order.type,
            targetCount: order.count,
            collectedCount: 0,
        }));
        this.currentOrder = this.orderQueue.length > 0 ? this.orderQueue[0] : null;
        this.activeOrderSlots = config.activeOrderSlots;

        this.basketCapacity = config.basketCapacity;
        this.basketItems = [];

        this.boardItems = (config.content || []).map((item) => ({
            instanceId: item.instanceId,
            type: item.type,
            assetId: item.assetId,
        }));

        this.elapsedSeconds = 0;
        this.isPaused = false;
        this.isSettled = false;
        this.reviveCount = 0;
        const n = this.boardItems.length;
        this.threeStarTime = Math.max(90, Math.round(n * 2.2));
        this.twoStarTime = Math.max(150, Math.round(n * 3.5));

        this.status = 'playing';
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

    /**
     * 失败后复活：把暂存篮物品退回场景并恢复进行中状态。
     * 仅 status === 'fail' 时生效，否则返回空数组且不改状态。
     */
    public revive(): BasketItemState[] {
        if (this.status !== 'fail') return [];
        this.status = 'playing';
        this.isSettled = false;
        this.reviveCount += 1;
        return this._returnBasketToBoard();
    }

    /**
     * 清空暂存篮并把物品退回场景（不清除暂停/结算状态）。
     * 仅 status === 'playing' 时生效。
     */
    public clearBasketToBoard(): BasketItemState[] {
        if (this.status !== 'playing') return [];
        return this._returnBasketToBoard();
    }

    /** GM 直接通关：仅在正常进行中生效；清空订单队列并进入胜利/已结算状态（棋盘物品不动） */
    public forceWin(): boolean {
        if (this.status !== 'playing' || this.isPaused || this.isSettled) return false;
        this.orderQueue = [];
        this.currentOrder = null;
        this.status = 'win';
        this.isSettled = true;
        return true;
    }

    /** 暂存篮全部退回 boardItems 末尾（视为上层），返回退回的物品 */
    private _returnBasketToBoard(): BasketItemState[] {
        const returned = [...this.basketItems];
        this.basketItems = [];
        for (const item of returned) {
            this.boardItems.push({
                instanceId: item.instanceId,
                type: item.type,
                assetId: item.assetId,
            });
        }
        return returned;
    }

    /** 激活订单：订单队列中前 N 个（N 至少为 1） */
    public getActiveOrders(): OrderState[] {
        const slots = Math.max(1, this.activeOrderSlots || 1);
        return this.orderQueue.slice(0, slots);
    }

    /** 暂存篮空槽数量（用于界面显示空篮槽） */
    public getEmptyBasketSlotCount(): number {
        return Math.max(0, this.basketCapacity - this.basketItems.length);
    }

    /**
     * 点击棋盘物品的规则唯一入口。
     * 判定顺序：状态检查 → 查找物品 → 匹配激活订单 / 进暂存篮 / 失败 → 同步当前订单与状态。
     */
    public clickItem(instanceId: string): ClickResult {
        const result: ClickResult = {
            target: 'none',
            item: null,
            completedOrderTypes: [],
            consumedFromBasket: [],
            status: this.status,
        };

        // 1. 只在进行中、未暂停、未结算时响应点击
        if (this.status !== 'playing' || this.isPaused || this.isSettled) {
            return result;
        }

        // 2. 在棋盘剩余物品中按 instanceId 查找
        const itemIndex = this.boardItems.findIndex((item) => item.instanceId === instanceId);
        if (itemIndex < 0) {
            return result;
        }

        // 3. 找到后先从棋盘移除
        const [item] = this.boardItems.splice(itemIndex, 1);
        result.item = item;

        // 4. 在激活订单中按 type 查找第一个未集齐的订单
        const matchedOrder = this.getActiveOrders().find(
            (order) => order.type === item.type && order.collectedCount < order.targetCount
        );

        if (matchedOrder) {
            // 命中激活订单：交付
            result.target = 'order';
            matchedOrder.collectedCount += 1;

            if (matchedOrder.collectedCount >= matchedOrder.targetCount) {
                this._completeOrder(matchedOrder, result);
                if (this.orderQueue.length === 0) {
                    this.status = 'win';
                    this.isSettled = true;
                } else {
                    this._autoConsumeBasket(result);
                }
            }
        } else if (this.basketItems.length < this.basketCapacity) {
            // 未命中且暂存篮未满：进暂存篮
            result.target = 'basket';
            this.basketItems.push({
                instanceId: item.instanceId,
                type: item.type,
                assetId: item.assetId,
            });
        } else {
            // 未命中且暂存篮已满（容量为 0 同样视为已满）
            result.target = 'none';
            this.status = 'fail';
            this.isSettled = true;
        }

        // 5. 同步当前订单与结果状态
        this.currentOrder = this.orderQueue.length > 0 ? this.orderQueue[0] : null;
        result.status = this.status;
        return result;
    }

    /** 订单完成：从订单队列移除并记录类型 */
    private _completeOrder(order: OrderState, result: ClickResult): void {
        const index = this.orderQueue.indexOf(order);
        if (index >= 0) {
            this.orderQueue.splice(index, 1);
        }
        result.completedOrderTypes.push(order.type);
    }

    /**
     * 暂存篮自动抵扣循环：仅在某订单完成、新订单补位后触发。
     * 每轮按激活订单顺序找第一个能在暂存篮中匹配的类型，抵扣一个物品。
     */
    private _autoConsumeBasket(result: ClickResult): void {
        while (this.status === 'playing') {
            let matchedOrder: OrderState | null = null;
            let matchedBasketIndex = -1;

            for (const order of this.getActiveOrders()) {
                if (order.collectedCount >= order.targetCount) continue;
                const index = this.basketItems.findIndex((item) => item.type === order.type);
                if (index >= 0) {
                    matchedOrder = order;
                    matchedBasketIndex = index;
                    break;
                }
            }

            if (!matchedOrder || matchedBasketIndex < 0) {
                break;
            }

            const [consumed] = this.basketItems.splice(matchedBasketIndex, 1);
            result.consumedFromBasket.push(consumed);
            matchedOrder.collectedCount += 1;

            if (matchedOrder.collectedCount >= matchedOrder.targetCount) {
                this._completeOrder(matchedOrder, result);
                if (this.orderQueue.length === 0) {
                    this.status = 'win';
                    this.isSettled = true;
                }
            }
        }
    }
}
