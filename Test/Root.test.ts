/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { AudioClip, AudioSource, Node, ResolutionPolicy } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { Root } from '../assets/scripts/core/Root';
import { UserData } from '../assets/scripts/core/UserData';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import {
    bundleCalls,
    bundleLoadCalls,
    installDefaultBundleLoader,
    makeCustomPrefab,
    resetMock,
    waitFor,
} from './helpers';

function resetAudio(): any {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
    return am;
}

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    resetAudio();
});

// 注意：本文件第一条测试要验证 Bundle 预加载顺序，需在其他测试触发 Bundle 缓存前执行
test('Root.bootstrapGame 依次预加载 resources/config/assets_bundle，进度单调递增到 1，并加载配置', async () => {
    installDefaultBundleLoader();
    const progress: number[] = [];

    await Root.bootstrapGame((ratio) => progress.push(ratio));

    assert.deepEqual(bundleLoadCalls(), ['resources', 'config', 'assets_bundle']);
    assert.equal(progress.length, 4);
    assert.ok(Math.abs(progress[0] - (1 / 3) * 0.7) < 1e-9);
    assert.ok(Math.abs(progress[1] - (2 / 3) * 0.7) < 1e-9);
    assert.ok(Math.abs(progress[2] - 0.7) < 1e-9);
    assert.ok(Math.abs(progress[3] - 1) < 1e-9);
    for (let i = 1; i < progress.length; i++) {
        assert.ok(progress[i] >= progress[i - 1]);
    }
    const configPaths = bundleCalls()
        .filter((call) => call.bundle === 'config')
        .map((call) => call.path);
    assert.deepEqual(configPaths.slice(0, 4), [
        'json/levelconfig',
        'json/itemtype',
        'json/itemeffect',
        'json/albumphoto',
    ]);
});

test('onLoad 按窗口比例设置分辨率策略，onDestroy 取消 canvas-resize 监听', () => {
    const canvas = new Node('Canvas');
    const root = canvas.addComponent(Root);
    (root as any).onLoad();
    assert.equal((getView() as any)._listeners.length, 1);

    getMockScreen().windowSize = { width: 1920, height: 1080 };
    (root as any)._applyResolution();
    assert.deepEqual(getMockView().designResolution, {
        width: 720,
        height: 1560,
        policy: ResolutionPolicy.SHOW_ALL,
    });

    getMockScreen().windowSize = { width: 720, height: 1560 };
    (root as any)._applyResolution();
    assert.equal(getMockView().designResolution.policy, ResolutionPolicy.FIXED_WIDTH);

    getMockScreen().windowSize = { width: 800, height: 1560 };
    (root as any)._applyResolution();
    assert.equal(getMockView().designResolution.policy, ResolutionPolicy.FIXED_HEIGHT);

    getMockScreen().windowSize = { width: 0, height: 0 };
    (root as any)._applyResolution();
    assert.equal(getMockView().designResolution.policy, ResolutionPolicy.SHOW_ALL);

    (root as any).onDestroy();
    assert.equal((getView() as any)._listeners.length, 0);
});

test('start 初始化 LayerManager、音频与存档、注册 GameLayer 工厂并打开 LoadingLayer', async () => {
    installDefaultBundleLoader({
        overrides: {
            'resources:prefab/LoadingLayer': makeCustomPrefab('LoadingLayer', () => new Node('LoadingLayer')),
        },
    });
    const canvas = new Node('Canvas');
    const root = canvas.addComponent(Root);
    (root as any).onLoad();
    const configureCalls: any[] = [];
    const originalConfigure = PlatformManager.instance.configure;
    PlatformManager.instance.configure = (partial) => {
        configureCalls.push(partial);
        originalConfigure.call(PlatformManager.instance, partial);
    };
    try {
        await (root as any).start();
    } finally {
        PlatformManager.instance.configure = originalConfigure;
    }

    assert.ok(configureCalls.some((partial) => partial.mockMode === true));
    assert.deepEqual(
        canvas.children.map((child) => child.name),
        ['LayerUI', 'LayerPopUp', 'LayerDialog', 'LayerNotify']
    );
    assert.equal(canvas.getComponents(AudioSource).length, 2);
    const layerUi = canvas.getChildByName('LayerUI')!;
    assert.ok(layerUi.getChildByName('LoadingLayer'));
    assert.ok(
        bundleCalls().some((call) => call.bundle === 'resources' && call.path === 'prefab/LoadingLayer')
    );

    // SETTING_CHANGED 触发音频同步
    let syncCalls = 0;
    const originalSync = AudioManager.instance.syncMusicState.bind(AudioManager.instance);
    AudioManager.instance.syncMusicState = () => {
        syncCalls++;
    };
    try {
        EventManager.instance.emit(GameEvent.SETTING_CHANGED, 'musicVolume', 0);
        assert.equal(syncCalls, 1);
    } finally {
        AudioManager.instance.syncMusicState = originalSync;
    }

    // 工厂注册：打开 GameLayer 走代码工厂，不请求原版 GameLayer 预制体
    UserData.instance.data.guideCompleted = true;
    UserData.instance.data.level2TipShown = true;
    const gameNode = await LayerManager.instance.open(UIID.GameLayer, { level: 2 });
    assert.ok(gameNode);
    assert.equal(gameNode!.name, 'GameLayer');
    assert.equal(gameNode!.parent, layerUi);
    assert.ok(gameNode!.getComponent(GameLayer));
    assert.equal(
        bundleCalls().some(
            (call) => call.bundle === 'assets_bundle' && call.path === 'prefab/layer/GameLayer'
        ),
        false
    );
    (root as any).onDestroy();
});

test('bootstrapGame 完成后调用进度 1.0 并加载播放背景音乐', async () => {
    installDefaultBundleLoader();
    const host = new Node('Canvas');
    AudioManager.instance.init(host);
    const progress: number[] = [];

    await Root.bootstrapGame((ratio) => progress.push(ratio));

    assert.equal(progress[progress.length - 1], 1);
    await waitFor(
        () =>
            bundleCalls().some(
                (call) =>
                    call.bundle === 'assets_level' && call.path === 'sound/background' && call.type === AudioClip
            ) && ((AudioManager.instance as any)._musicSource as AudioSource).playing,
        'bootstrapGame 未加载播放背景音乐'
    );
    const music = (AudioManager.instance as any)._musicSource as AudioSource;
    assert.ok(music.clip);
    assert.equal(music.volume, 0.6);
    assert.equal(music.loop, true);
});

function getView(): any {
    return getMockView();
}

function getMockView(): any {
    return (globalThis as any).__CC_MOCK__.view;
}

function getMockScreen(): any {
    return (globalThis as any).__CC_MOCK__.screen;
}
