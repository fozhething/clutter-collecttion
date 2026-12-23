export enum GameEvent {
    // 全局流程
    CONFIG_LOADED = 'CONFIG_LOADED',
    GAME_ENTER = 'GAME_ENTER',
    RETURN_HOME = 'RETURN_HOME',

    // 资源与加载
    LOADING_PROGRESS = 'LOADING_PROGRESS',

    // 玩家数据
    ENERGY_CHANGED = 'ENERGY_CHANGED',
    LEVEL_PROGRESS_CHANGED = 'LEVEL_PROGRESS_CHANGED',
    ALBUM_PHOTO_UNLOCKED = 'ALBUM_PHOTO_UNLOCKED',
    SETTING_CHANGED = 'SETTING_CHANGED',

    // 关卡内核心事件
    LEVEL_INIT_DONE = 'LEVEL_INIT_DONE',
    ITEM_CLICKED = 'ITEM_CLICKED',
    ITEM_COLLECTED_TO_ORDER = 'ITEM_COLLECTED_TO_ORDER',
    ITEM_ADDED_TO_BASKET = 'ITEM_ADDED_TO_BASKET',
    ORDER_COMPLETED = 'ORDER_COMPLETED',
    BASKET_FULL = 'BASKET_FULL',
    BASKET_CLEARED = 'BASKET_CLEARED',
    LEVEL_WIN = 'LEVEL_WIN',
    LEVEL_FAIL = 'LEVEL_FAIL',
    LEVEL_REVIVE = 'LEVEL_REVIVE',
    LEVEL_RESTART = 'LEVEL_RESTART',

    // 道具与提示
    USE_TOOL_MAGNET = 'USE_TOOL_MAGNET',
    USE_TOOL_SHUFFLE = 'USE_TOOL_SHUFFLE',
    USE_TOOL_HINT = 'USE_TOOL_HINT',

    // 引导与弹窗
    GUIDE_STEP_DONE = 'GUIDE_STEP_DONE',
    SHOW_NOTIFY = 'SHOW_NOTIFY',
}

type ListenerEntry = {
    callback: (...args: any[]) => void;
    target?: any;
    once: boolean;
};

/**
 * 全局事件管理器
 */
export class EventManager {
    private static _instance: EventManager | null = null;
    private _listeners: Map<string, ListenerEntry[]> = new Map();

    public static get instance(): EventManager {
        if (!this._instance) {
            this._instance = new EventManager();
        }
        return this._instance;
    }

    public on(event: string, callback: (...args: any[]) => void, target?: any): void {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, []);
        }
        const list = this._listeners.get(event)!;
        const exists = list.some((e) => e.callback === callback && e.target === target);
        if (!exists) {
            list.push({ callback, target, once: false });
        }
    }

    public once(event: string, callback: (...args: any[]) => void, target?: any): void {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, []);
        }
        this._listeners.get(event)!.push({ callback, target, once: true });
    }

    public off(event: string, callback: (...args: any[]) => void, target?: any): void {
        const list = this._listeners.get(event);
        if (!list) return;
        this._listeners.set(
            event,
            list.filter((e) => !(e.callback === callback && e.target === target))
        );
    }

    public targetOff(target: any): void {
        this._listeners.forEach((list, event) => {
            this._listeners.set(
                event,
                list.filter((e) => e.target !== target)
            );
        });
    }

    public emit(event: string, ...args: any[]): void {
        const list = this._listeners.get(event);
        if (!list || list.length === 0) return;
        const snapshot = [...list];
        const remaining: ListenerEntry[] = [];
        for (const entry of snapshot) {
            entry.callback.apply(entry.target, args);
            if (!entry.once) {
                remaining.push(entry);
            }
        }
        this._listeners.set(event, remaining);
    }
}
