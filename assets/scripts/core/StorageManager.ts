import { sys } from 'cc';

/**
 * 本地存储管理（兼容微信小游戏与浏览器 LocalStorage）
 */
export class StorageManager {
    private static readonly PREFIX = 'fkszw_offline_';

    public static setItem(key: string, value: any): void {
        const fullKey = this.PREFIX + key;
        const raw = typeof value === 'string' ? value : JSON.stringify(value);
        try {
            if (typeof (globalThis as any).wx !== 'undefined' && (globalThis as any).wx.setStorageSync) {
                (globalThis as any).wx.setStorageSync(fullKey, raw);
            } else {
                sys.localStorage.setItem(fullKey, raw);
            }
        } catch (e) {
            console.warn('[StorageManager] setItem failed:', fullKey, e);
        }
    }

    public static getItem<T = string>(key: string, defaultValue: T): T {
        const fullKey = this.PREFIX + key;
        try {
            let raw: string | null = null;
            if (typeof (globalThis as any).wx !== 'undefined' && (globalThis as any).wx.getStorageSync) {
                raw = (globalThis as any).wx.getStorageSync(fullKey);
            } else {
                raw = sys.localStorage.getItem(fullKey);
            }
            if (raw === null || raw === undefined || raw === '') {
                return defaultValue;
            }
            if (typeof defaultValue === 'string') {
                return raw as unknown as T;
            }
            return JSON.parse(raw) as T;
        } catch {
            return defaultValue;
        }
    }

    public static removeItem(key: string): void {
        const fullKey = this.PREFIX + key;
        try {
            if (typeof (globalThis as any).wx !== 'undefined' && (globalThis as any).wx.removeStorageSync) {
                (globalThis as any).wx.removeStorageSync(fullKey);
            } else {
                sys.localStorage.removeItem(fullKey);
            }
        } catch (e) {
            console.warn('[StorageManager] removeItem failed:', fullKey, e);
        }
    }
}
