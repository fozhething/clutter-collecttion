/**
 * 可配置的数据埋点 Mock（替代原 ThinkingData / DataNexus 线上上报）
 */
export class AnalyticsMock {
    public static enabled = true;

    public static track(eventName: string, props?: Record<string, any>): void {
        if (!this.enabled) return;
        console.log(`[Analytics:Mock] ${eventName}`, props || {});
    }

    public static trackStartLevel(level: number): void {
        this.track('level_start', { level });
    }

    public static trackFinishLevel(level: number, win: boolean, stars: number, costSec: number): void {
        this.track('level_finish', { level, win, stars, costSec });
    }

    public static trackAdClick(scene: string, success: boolean): void {
        this.track('ad_reward', { scene, success });
    }
}
