/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AnalyticsMock } from '../assets/scripts/platform/AnalyticsMock';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { waitFor } from './helpers';

const DEFAULT_SHARE_TITLE = '疯狂收杂物 - 强迫症最爱的整理小游戏！';
const DEFAULT_SHARE_IMAGE = '';

function resetPlatformManager(): void {
    const pm: any = PlatformManager.instance;
    pm._rewardedAd = null;
    pm._bannerAd = null;
    PlatformManager.instance.configure({
        mockMode: true,
        rewardVideoAdUnitId: 'adunit-mock-reward-001',
        interstitialAdUnitId: 'adunit-mock-interstitial-001',
        bannerAdUnitId: 'adunit-mock-banner-001',
        shareTitle: DEFAULT_SHARE_TITLE,
        shareImageUrl: DEFAULT_SHARE_IMAGE,
    });
}

beforeEach(() => {
    delete (globalThis as any).wx;
    resetPlatformManager();
});

test('非微信环境：isWechat 为 false，激励视频走 Mock 返回 true 并打印日志', async () => {
    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: any[]) => logs.push(args.join(' '));
    try {
        assert.equal(PlatformManager.instance.isWechat, false);
        const ok = await PlatformManager.instance.showRewardedVideoAd('level_revive');
        assert.equal(ok, true);
        assert.ok(logs.some((line) => line.includes('[PlatformManager:Mock]') && line.includes('level_revive')));
    } finally {
        console.log = originalLog;
    }
});

test('非微信环境下 configure({mockMode:false}) 仍走 Mock；分享返回 true', async () => {
    PlatformManager.instance.configure({ mockMode: false });
    const ok = await PlatformManager.instance.showRewardedVideoAd('add_energy');
    assert.equal(ok, true);
    assert.equal(await PlatformManager.instance.shareAppMessage('from=test'), true);

    assert.doesNotThrow(() => PlatformManager.instance.showBannerAd());
    assert.doesNotThrow(() => PlatformManager.instance.hideBannerAd());
    assert.doesNotThrow(() => PlatformManager.instance.showInterstitialAd());
    assert.doesNotThrow(() => PlatformManager.instance.navigateToSidebar());
});

test('wx 环境识别 isWechat；mockMode 为 true 时广告仍走 Mock，分享调用 wx.shareAppMessage', async () => {
    const wxCalls: any[] = [];
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        shareAppMessage: (payload: any) => wxCalls.push(payload),
    };
    assert.equal(PlatformManager.instance.isWechat, true);

    assert.equal(await PlatformManager.instance.showRewardedVideoAd('fill_basket_clear'), true);
    assert.equal(await PlatformManager.instance.shareAppMessage('q=1'), true);
    assert.equal(wxCalls.length, 1);
    assert.equal(wxCalls[0].query, 'q=1');
});

afterEach(() => {
    delete (globalThis as any).wx;
    resetPlatformManager();
    AnalyticsMock.enabled = true;
});

interface FakeRewardedAdBehavior {
    ended?: boolean;
    loadReject?: boolean;
    showReject?: boolean;
}

function makeFakeRewardedAd(behavior: FakeRewardedAdBehavior = {}): any {
    return {
        closeHandlers: [] as any[],
        errorHandlers: [] as any[],
        loadCalls: 0,
        showCalls: 0,
        offCloseCalls: 0,
        offErrorCalls: 0,
        onClose(fn: any) {
            this.closeHandlers.push(fn);
        },
        offClose(fn: any) {
            this.offCloseCalls++;
            this.closeHandlers = this.closeHandlers.filter((h: any) => h !== fn);
        },
        onError(fn: any) {
            this.errorHandlers.push(fn);
        },
        offError(fn: any) {
            this.offErrorCalls++;
            this.errorHandlers = this.errorHandlers.filter((h: any) => h !== fn);
        },
        load() {
            this.loadCalls++;
            return behavior.loadReject ? Promise.reject(new Error('load fail')) : Promise.resolve();
        },
        show() {
            this.showCalls++;
            if (behavior.showReject) return Promise.reject(new Error('show fail'));
            for (const fn of [...this.closeHandlers]) {
                fn({ isEnded: !!behavior.ended });
            }
            return Promise.resolve();
        },
    };
}

test('微信激励视频：load→show 后 onClose({isEnded:true}) resolve true，并清理回调', async () => {
    const ad = makeFakeRewardedAd({ ended: true });
    let createArgs: any = null;
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        createRewardedVideoAd: (opts: any) => {
            createArgs = opts;
            return ad;
        },
    };
    PlatformManager.instance.configure({ mockMode: false, rewardVideoAdUnitId: 'ad-unit-test' });

    const ok = await PlatformManager.instance.showRewardedVideoAd('level_revive');

    assert.equal(ok, true);
    assert.deepEqual(createArgs, { adUnitId: 'ad-unit-test' });
    assert.equal(ad.loadCalls, 1);
    assert.equal(ad.showCalls, 1);
    assert.equal(ad.closeHandlers.length, 0);
    assert.equal(ad.errorHandlers.length, 0);
    assert.ok(ad.offCloseCalls >= 1);
    assert.ok(ad.offErrorCalls >= 1);
});

test('微信激励视频：onClose({isEnded:false}) resolve false', async () => {
    const ad = makeFakeRewardedAd({ ended: false });
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        createRewardedVideoAd: () => ad,
    };
    PlatformManager.instance.configure({ mockMode: false });
    const ok = await PlatformManager.instance.showRewardedVideoAd('level_revive');
    assert.equal(ok, false);
});

test('微信激励视频：load 失败时回退再次调用 show，仍能按 onClose 结果 resolve', async () => {
    const ad = makeFakeRewardedAd({ ended: true, loadReject: true });
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        createRewardedVideoAd: () => ad,
    };
    PlatformManager.instance.configure({ mockMode: false });
    const ok = await PlatformManager.instance.showRewardedVideoAd('add_energy');
    assert.equal(ok, true);
    assert.equal(ad.loadCalls, 1);
    assert.equal(ad.showCalls, 1);
});

test('微信激励视频：load 与 show 均失败时 resolve false', async () => {
    const ad = makeFakeRewardedAd({ ended: true, loadReject: true, showReject: true });
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        createRewardedVideoAd: () => ad,
    };
    PlatformManager.instance.configure({ mockMode: false });
    const ok = await PlatformManager.instance.showRewardedVideoAd('fill_basket_clear');
    assert.equal(ok, false);
    assert.equal(ad.loadCalls, 1);
    assert.equal(ad.showCalls, 1);
});

test('微信 Banner：showBannerAd 创建并展示，二次调用复用实例；hideBannerAd 隐藏', () => {
    const createdOpts: any[] = [];
    const banners: any[] = [];
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        createBannerAd: (opts: any) => {
            createdOpts.push(opts);
            const banner = {
                showCalls: 0,
                hideCalls: 0,
                show() {
                    this.showCalls++;
                },
                hide() {
                    this.hideCalls++;
                },
            };
            banners.push(banner);
            return banner;
        },
    };
    PlatformManager.instance.configure({ mockMode: false, bannerAdUnitId: 'banner-unit' });

    PlatformManager.instance.showBannerAd();
    PlatformManager.instance.showBannerAd();

    assert.equal(createdOpts.length, 1);
    assert.equal(createdOpts[0].adUnitId, 'banner-unit');
    assert.deepEqual(createdOpts[0].style, { left: 0, top: 567, width: 375 });
    assert.equal(banners.length, 1);
    assert.equal(banners[0].showCalls, 2);

    PlatformManager.instance.hideBannerAd();
    assert.equal(banners[0].hideCalls, 1);
});

test('微信插屏：showInterstitialAd 创建实例并依次 load/show', async () => {
    let createOpts: any = null;
    const calls: string[] = [];
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        createInterstitialAd: (opts: any) => {
            createOpts = opts;
            return {
                load: () => {
                    calls.push('load');
                    return Promise.resolve();
                },
                show: () => {
                    calls.push('show');
                    return Promise.resolve();
                },
            };
        },
    };
    PlatformManager.instance.configure({ mockMode: false, interstitialAdUnitId: 'inter-unit' });

    PlatformManager.instance.showInterstitialAd();
    await waitFor(() => calls.includes('show'), '插屏广告未调用 show');

    assert.deepEqual(createOpts, { adUnitId: 'inter-unit' });
    assert.deepEqual(calls, ['load', 'show']);
});

test('微信分享与侧边栏：shareAppMessage 透传标题/图片/query，navigateToSidebar 调用 navigateToScene', async () => {
    const shareCalls: any[] = [];
    const sceneCalls: any[] = [];
    (globalThis as any).wx = {
        getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667 }),
        shareAppMessage: (payload: any) => shareCalls.push(payload),
        navigateToScene: (options: any) => sceneCalls.push(options),
    };
    PlatformManager.instance.configure({
        mockMode: false,
        shareTitle: '测试标题',
        shareImageUrl: 'https://example.com/share.png',
    });

    assert.equal(await PlatformManager.instance.shareAppMessage('q=1'), true);
    assert.deepEqual(shareCalls, [
        {
            title: '测试标题',
            imageUrl: 'https://example.com/share.png',
            query: 'q=1',
        },
    ]);

    PlatformManager.instance.navigateToSidebar();
    assert.deepEqual(sceneCalls, [{ scene: 'sidebar' }]);
});

test('AnalyticsMock 输出事件日志，enabled=false 时静默', () => {
    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: any[]) => logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
    try {
        AnalyticsMock.trackStartLevel(1);
        AnalyticsMock.trackFinishLevel(2, true, 3, 42);
        AnalyticsMock.trackAdClick('level_revive', true);
        assert.ok(logs.some((line) => line.includes('[Analytics:Mock] level_start')));
        assert.ok(logs.some((line) => line.includes('[Analytics:Mock] level_finish') && line.includes('costSec')));
        assert.ok(logs.some((line) => line.includes('[Analytics:Mock] ad_reward')));

        const count = logs.length;
        AnalyticsMock.enabled = false;
        AnalyticsMock.track('ignored');
        assert.equal(logs.length, count);
    } finally {
        console.log = originalLog;
    }
});
