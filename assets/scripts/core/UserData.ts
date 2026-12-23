import { EventManager, GameEvent } from './EventManager';
import { StorageManager } from './StorageManager';

export interface UserSettings {
    music: boolean;
    effect: boolean;
    vibrate: boolean;
    musicVolume: number;
    effectVolume: number;
}

export interface UserSaveData {
    currentLevel: number;
    maxUnlockedLevel: number;
    energy: number;
    maxEnergy: number;
    lastEnergyRecoverTime: number;
    levelStars: Record<number, number>;
    levelBestTimes: Record<number, number>;
    unlockedPhotos: string[];
    guideCompleted: boolean;
    level2TipShown: boolean;
    settings: UserSettings;
}

const DEFAULT_SAVE: UserSaveData = {
    currentLevel: 1,
    maxUnlockedLevel: 1,
    energy: 5,
    maxEnergy: 5,
    lastEnergyRecoverTime: 0,
    levelStars: {},
    levelBestTimes: {},
    unlockedPhotos: [],
    guideCompleted: false,
    level2TipShown: false,
    settings: {
        music: true,
        effect: true,
        vibrate: true,
        musicVolume: 1,
        effectVolume: 1,
    },
};

/**
 * 单机玩家存档数据模型
 */
export class UserData {
    private static _instance: UserData | null = null;
    private static readonly SAVE_KEY = 'user_save_v1';
    public static readonly ENERGY_RECOVER_SECONDS = 300; // 5 分钟恢复 1 点体力

    private _data: UserSaveData = JSON.parse(JSON.stringify(DEFAULT_SAVE));

    public static get instance(): UserData {
        if (!this._instance) {
            this._instance = new UserData();
            this._instance.load();
        }
        return this._instance;
    }

    public get data(): UserSaveData {
        return this._data;
    }

    public load(): void {
        const saved = StorageManager.getItem<Partial<UserSaveData>>(UserData.SAVE_KEY, {});
        this._data = {
            ...DEFAULT_SAVE,
            ...saved,
            settings: {
                ...DEFAULT_SAVE.settings,
                ...(saved.settings || {}),
            },
        };
        this.refreshEnergyRecovery();
    }

    public save(): void {
        StorageManager.setItem(UserData.SAVE_KEY, this._data);
    }

    public refreshEnergyRecovery(): void {
        const now = Math.floor(Date.now() / 1000);
        if (this._data.energy >= this._data.maxEnergy) {
            this._data.lastEnergyRecoverTime = now;
            return;
        }
        if (this._data.lastEnergyRecoverTime <= 0) {
            this._data.lastEnergyRecoverTime = now;
            return;
        }
        const elapsed = now - this._data.lastEnergyRecoverTime;
        if (elapsed >= UserData.ENERGY_RECOVER_SECONDS) {
            const recovered = Math.floor(elapsed / UserData.ENERGY_RECOVER_SECONDS);
            this._data.energy = Math.min(this._data.maxEnergy, this._data.energy + recovered);
            this._data.lastEnergyRecoverTime =
                this._data.energy >= this._data.maxEnergy
                    ? now
                    : this._data.lastEnergyRecoverTime + recovered * UserData.ENERGY_RECOVER_SECONDS;
            this.save();
            EventManager.instance.emit(GameEvent.ENERGY_CHANGED, this._data.energy);
        }
    }

    public consumeEnergy(amount = 1): boolean {
        this.refreshEnergyRecovery();
        if (this._data.energy < amount) return false;
        const wasFull = this._data.energy >= this._data.maxEnergy;
        this._data.energy -= amount;
        if (wasFull) {
            this._data.lastEnergyRecoverTime = Math.floor(Date.now() / 1000);
        }
        this.save();
        EventManager.instance.emit(GameEvent.ENERGY_CHANGED, this._data.energy);
        return true;
    }

    public addEnergy(amount: number): void {
        this._data.energy = Math.min(this._data.maxEnergy + 10, this._data.energy + amount);
        this.save();
        EventManager.instance.emit(GameEvent.ENERGY_CHANGED, this._data.energy);
    }

    public recordLevelWin(level: number, stars: number, elapsedSeconds = 0): void {
        const prev = this._data.levelStars[level] || 0;
        if (stars > prev) {
            this._data.levelStars[level] = stars;
        }
        if (elapsedSeconds > 0) {
            if (!this._data.levelBestTimes) this._data.levelBestTimes = {};
            const prevTime = this._data.levelBestTimes[level] || 0;
            if (prevTime === 0 || elapsedSeconds < prevTime) {
                this._data.levelBestTimes[level] = elapsedSeconds;
            }
        }
        if (level >= this._data.maxUnlockedLevel) {
            this._data.maxUnlockedLevel = level + 1;
        }
        this._data.currentLevel = level + 1;
        this.save();
        EventManager.instance.emit(GameEvent.LEVEL_PROGRESS_CHANGED, level, stars);
    }

    public getTotalStars(): number {
        return Object.values(this._data.levelStars).reduce((sum, s) => sum + s, 0);
    }

    public unlockPhoto(photoId: string): boolean {
        if (this._data.unlockedPhotos.includes(photoId)) return false;
        this._data.unlockedPhotos.push(photoId);
        this.save();
        EventManager.instance.emit(GameEvent.ALBUM_PHOTO_UNLOCKED, photoId);
        return true;
    }

    public updateSetting<K extends keyof UserSettings>(key: K, value: UserSettings[K]): void {
        this._data.settings[key] = value;
        if (key === 'musicVolume') {
            this._data.settings.music = (value as number) > 0.02;
        } else if (key === 'effectVolume') {
            this._data.settings.effect = (value as number) > 0.02;
        }
        this.save();
        EventManager.instance.emit(GameEvent.SETTING_CHANGED, key, value);
    }

    public resetAll(): void {
        this._data = JSON.parse(JSON.stringify(DEFAULT_SAVE));
        this.save();
    }

    /** 测试隔离用：重置为默认数据并清空本地存档，不触发事件 */
    public reset(): void {
        this._data = JSON.parse(JSON.stringify(DEFAULT_SAVE));
        StorageManager.removeItem(UserData.SAVE_KEY);
    }
}
