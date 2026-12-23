/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Node, ResolutionPolicy } from 'cc';
import { Root } from '../assets/scripts/core/Root';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { bundleCalls, bundleLoadCalls, installDefaultBundleLoader, makeCustomPrefab, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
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

test('start 初始化 LayerManager、注册 GameLayer 工厂并打开 LoadingLayer', async () => {
    installDefaultBundleLoader({
        overrides: {
            'resources:prefab/LoadingLayer': makeCustomPrefab('LoadingLayer', () => new Node('LoadingLayer')),
        },
    });
    const canvas = new Node('Canvas');
    const root = canvas.addComponent(Root);
    (root as any).onLoad();
    await (root as any).start();

    assert.deepEqual(
        canvas.children.map((child) => child.name),
        ['LayerUI', 'LayerPopUp', 'LayerDialog', 'LayerNotify']
    );
    const layerUi = canvas.getChildByName('LayerUI')!;
    assert.ok(layerUi.getChildByName('LoadingLayer'));
    assert.ok(
        bundleCalls().some((call) => call.bundle === 'resources' && call.path === 'prefab/LoadingLayer')
    );

    // 工厂注册：打开 GameLayer 走代码工厂，不请求原版 GameLayer 预制体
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
