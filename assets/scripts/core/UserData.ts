import { EventManager, GameEvent } from './EventManager';

export interface UserDataShape {
    energy: number;
    maxEnergy: number;
    currentLevel: number;
    maxUnlockedLevel: number;
    levelStars: Record<number, number>;
    levelBestTimes: Record<number, number>;
    unlockedPhotos: string[];
}

function createDefaultData(): UserDataShape {
    return {
        energy: 5,
        maxEnergy: 5,
        currentLevel: 1,
        maxUnlockedLevel: 1,
        levelStars: {},
        levelBestTimes: {},
        unlockedPhotos: [],
    };
}

/**
 * 简化内存版玩家进度（第四阶段临时实现，无存储、无体力扣减）。
 * 第五阶段会在保持对外接口不变的前提下替换内部存储/体力逻辑。
 */
export class UserData {
    public static readonly ENERGY_RECOVER_SECONDS = 300;

    private static _instance: UserData | null = null;

    public static get instance(): UserData {
        if (!this._instance) {
            this._instance = new UserData();
        }
        return this._instance;
    }

    public data: UserDataShape = createDefaultData();

    /** 本阶段空实现（留接口） */
    public load(): void {
        // 第五阶段接入本地存档
    }

    /** 本阶段空实现（留接口） */
    public refreshEnergyRecovery(): void {
        // 第五阶段接入体力恢复
    }

    /** 本阶段恒返回 true，不扣减 */
    public consumeEnergy(_amount: number): boolean {
        return true;
    }

    public completeLevel(level: number): void {
        this.data.maxUnlockedLevel = Math.min(315, Math.max(this.data.maxUnlockedLevel, level + 1));
        if (level >= this.data.currentLevel) {
            this.data.currentLevel = Math.min(315, level + 1);
        }
        EventManager.instance.emit(GameEvent.LEVEL_PROGRESS_CHANGED);
    }

    /** 测试隔离用：重置为默认数据 */
    public reset(): void {
        this.data = createDefaultData();
    }
}
