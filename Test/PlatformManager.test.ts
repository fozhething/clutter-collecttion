/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AnalyticsMock } from '../assets/scripts/platform/AnalyticsMock';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';

beforeEach(() => {
    delete (globalThis as any).wx;
    PlatformManager.instance.configure({ mockMode: true });
});

afterEach(() => {
    delete (globalThis as any).wx;
    PlatformManager.instance.configure({ mockMode: true });
    AnalyticsMock.enabled = true;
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
