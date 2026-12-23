export interface PlatformConfig {
    /** 是否启用离线 Mock 模式（非微信环境自动降级为 Mock） */
    mockMode: boolean;
    /** 微信激励视频广告位 ID */
    rewardVideoAdUnitId: string;
    /** 微信插屏广告位 ID */
    interstitialAdUnitId: string;
    /** 微信 Banner 广告位 ID */
    bannerAdUnitId: string;
    /** 分享标题与图片 */
    shareTitle: string;
    shareImageUrl: string;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
    mockMode: true,
    rewardVideoAdUnitId: 'adunit-mock-reward-001',
    interstitialAdUnitId: 'adunit-mock-interstitial-001',
    bannerAdUnitId: 'adunit-mock-banner-001',
    shareTitle: '疯狂收杂物 - 强迫症最爱的整理小游戏！',
    shareImageUrl: '',
};

/**
 * 平台与微信广告组件管理器
 * - 在微信小游戏环境且配置了真实 adUnitId 时调用 wx.createRewardedVideoAd 等原生组件
 * - 在浏览器/编辑器或 mockMode 下使用可配置的 Mock 流程
 */
export class PlatformManager {
    private static _instance: PlatformManager | null = null;
    private _config: PlatformConfig = { ...DEFAULT_PLATFORM_CONFIG };
    private _rewardedAd: any = null;
    private _bannerAd: any = null;

    public static get instance(): PlatformManager {
        if (!this._instance) {
            this._instance = new PlatformManager();
        }
        return this._instance;
    }

    public configure(partial: Partial<PlatformConfig>): void {
        this._config = { ...this._config, ...partial };
    }

    public get isWechat(): boolean {
        const wx = (globalThis as any).wx;
        return typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function';
    }

    /**
     * 激励视频广告（用于复活、加体力、道具获取）
     */
    public showRewardedVideoAd(sceneTag: string): Promise<boolean> {
        const wx = (globalThis as any).wx;
        if (!this.isWechat || this._config.mockMode || !wx.createRewardedVideoAd) {
            console.log(`[PlatformManager:Mock] 播放激励视频广告成功 (${sceneTag})`);
            return Promise.resolve(true);
        }

        return new Promise((resolve) => {
            try {
                if (!this._rewardedAd) {
                    this._rewardedAd = wx.createRewardedVideoAd({
                        adUnitId: this._config.rewardVideoAdUnitId,
                    });
                }
                const onClose = (res: { isEnded?: boolean } | undefined) => {
                    this._rewardedAd.offClose(onClose);
                    this._rewardedAd.offError(onError);
                    resolve(!res || !!res.isEnded);
                };
                const onError = (err: any) => {
                    console.warn('[PlatformManager] 激励视频加载失败，降级放行:', err);
                    this._rewardedAd.offClose(onClose);
                    this._rewardedAd.offError(onError);
                    resolve(false);
                };
                this._rewardedAd.onClose(onClose);
                this._rewardedAd.onError(onError);
                this._rewardedAd
                    .load()
                    .then(() => this._rewardedAd.show())
                    .catch(() => {
                        this._rewardedAd.show().catch(() => resolve(false));
                    });
            } catch (e) {
                console.warn('[PlatformManager] RewardedVideoAd exception:', e);
                resolve(false);
            }
        });
    }

    public showBannerAd(): void {
        const wx = (globalThis as any).wx;
        if (!this.isWechat || this._config.mockMode || !wx.createBannerAd) return;
        try {
            if (!this._bannerAd) {
                const sysInfo = wx.getSystemInfoSync();
                this._bannerAd = wx.createBannerAd({
                    adUnitId: this._config.bannerAdUnitId,
                    style: {
                        left: 0,
                        top: sysInfo.windowHeight - 100,
                        width: sysInfo.windowWidth,
                    },
                });
            }
            this._bannerAd.show();
        } catch (e) {
            console.warn('[PlatformManager] showBannerAd failed:', e);
        }
    }

    public hideBannerAd(): void {
        this._bannerAd?.hide?.();
    }

    public showInterstitialAd(): void {
        const wx = (globalThis as any).wx;
        if (!this.isWechat || this._config.mockMode || !wx.createInterstitialAd) return;
        try {
            const ad = wx.createInterstitialAd({ adUnitId: this._config.interstitialAdUnitId });
            ad.load().then(() => ad.show()).catch(() => {});
        } catch {
            // ignore
        }
    }

    public shareAppMessage(query = ''): Promise<boolean> {
        const wx = (globalThis as any).wx;
        if (!this.isWechat || !wx.shareAppMessage) {
            console.log('[PlatformManager:Mock] 触发分享:', query);
            return Promise.resolve(true);
        }
        wx.shareAppMessage({
            title: this._config.shareTitle,
            imageUrl: this._config.shareImageUrl,
            query,
        });
        return Promise.resolve(true);
    }

    public navigateToSidebar(): void {
        const wx = (globalThis as any).wx;
        if (this.isWechat && wx.navigateToScene) {
            wx.navigateToScene({ scene: 'sidebar' });
        } else {
            console.log('[PlatformManager:Mock] 跳转侧边栏复访');
        }
    }
}
