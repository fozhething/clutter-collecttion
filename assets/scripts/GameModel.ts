import type { LevelConfig } from './ConfigLoader';

/** 本局运行状态 */
export type GameStatus = 'idle' | 'playing';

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

/**
 * 本局状态模型：持有订单队列、当前订单、暂存篮和运行状态。
 * 使用普通 TypeScript 编写（不依赖 cc），可传入小配置单独验证 initLevel。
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

        this.status = 'playing';
    }

    /** 暂存篮空槽数量（用于界面显示空篮槽） */
    public getEmptyBasketSlotCount(): number {
        return Math.max(0, this.basketCapacity - this.basketItems.length);
    }
}
