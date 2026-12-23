/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Label, Node, UIOpacity, UITransform, Widget } from 'cc';
import { BaseComp } from '../assets/scripts/ui/BaseComp';
import { LayerType, UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import {
    bundleCalls,
    installDefaultBundleLoader,
    makeCustomPrefab,
    makeLayerPrefabFromScript,
    resetMock,
} from './helpers';

class FakeComp extends BaseComp {
    public addedParams: any[] = [];
    public removedCount = 0;
    public throwOnAdded = false;

    public override onAdded(params?: any): void {
        if (this.throwOnAdded) throw new Error('onAdded boom');
        this.addedParams.push(params);
    }

    public override onRemoved(): void {
        this.removedCount++;
        super.onRemoved();
    }
}

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
});

function createCanvas(): Node {
    return new Node('Canvas');
}

test('init 创建/复用四个层节点，各带 720x1560 UITransform 与四边对齐 Widget', () => {
    const lm = LayerManager.instance;
    const canvas = createCanvas();

    lm.init(canvas);

    const names = canvas.children.map((child) => child.name);
    assert.deepEqual(names, ['LayerUI', 'LayerPopUp', 'LayerDialog', 'LayerNotify']);
    for (const child of canvas.children) {
        const tf = child.getComponent(UITransform)!;
        assert.deepEqual({ w: tf.contentSize.width, h: tf.contentSize.height }, { w: 720, h: 1560 });
        const widget = child.getComponent(Widget)!;
        assert.equal(widget.isAlignTop, true);
        assert.equal(widget.isAlignBottom, true);
        assert.equal(widget.isAlignLeft, true);
        assert.equal(widget.isAlignRight, true);
        assert.equal(widget.top, 0);
        assert.equal(widget.bottom, 0);
        assert.equal(widget.left, 0);
        assert.equal(widget.right, 0);
        assert.equal(widget.alignMode, Widget.AlignMode.ON_WINDOW_RESIZE);
    }

    // 重复 init 复用已有层节点，不重复创建
    lm.init(canvas);
    assert.equal(canvas.children.length, 4);
});

test('open 按配置从 assets_bundle 加载 HomeLayer 预制体并挂到 LayerUI，传入参数给 BaseComp.onAdded', async () => {
    installDefaultBundleLoader({
        overrides: {
            'assets_bundle:prefab/layer/HomeLayer': makeLayerPrefabFromScript('HomeLayer', FakeComp),
        },
    });
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);

    const node = await lm.open(UIID.HomeLayer, { from: 'test' });

    assert.ok(node);
    assert.equal(node!.name, 'HomeLayer');
    assert.equal(node!.parent, canvas.getChildByName(LayerType.UI));
    const comp = node!.getComponent(BaseComp) as FakeComp;
    assert.ok(comp);
    assert.equal(comp.uiId, UIID.HomeLayer);
    assert.deepEqual(comp.addedParams, [{ from: 'test' }]);
    assert.ok(
        bundleCalls().some(
            (call) =>
                call.bundle === 'assets_bundle' &&
                call.path === 'prefab/layer/HomeLayer' &&
                call.type.name === 'Prefab'
        )
    );
});

test('重复 open 已打开界面：不重复加载、置顶并再次调用 onAdded', async () => {
    installDefaultBundleLoader({
        overrides: {
            'assets_bundle:prefab/layer/HomeLayer': makeLayerPrefabFromScript('HomeLayer', FakeComp),
            'assets_bundle:prefab/layer/AlbumLayer': makeLayerPrefabFromScript('AlbumLayer', FakeComp),
        },
    });
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);

    const home = await lm.open(UIID.HomeLayer, { step: 1 });
    await lm.open(UIID.AlbumLayer);
    const album = canvas.getChildByName(LayerType.UI)!.getChildByName('AlbumLayer')!;
    const layerUi = canvas.getChildByName(LayerType.UI)!;
    assert.equal(home!.getSiblingIndex(), 0);
    assert.equal(album.getSiblingIndex(), 1);
    const homeLoadsBefore = bundleCalls().filter(
        (call) => call.bundle === 'assets_bundle' && call.path === 'prefab/layer/HomeLayer'
    ).length;

    const reopened = await lm.open(UIID.HomeLayer, { step: 2 });

    assert.equal(reopened, home);
    assert.equal(home!.active, true);
    assert.equal(home!.getSiblingIndex(), layerUi.children.length - 1);
    const homeLoadsAfter = bundleCalls().filter(
        (call) => call.bundle === 'assets_bundle' && call.path === 'prefab/layer/HomeLayer'
    ).length;
    assert.equal(homeLoadsAfter, homeLoadsBefore);
    const comp = home!.getComponent(BaseComp) as FakeComp;
    assert.deepEqual(comp.addedParams, [{ step: 1 }, { step: 2 }]);
});

test('并发两次 open 同一界面：只加载一次，第二次返回 null', async () => {
    installDefaultBundleLoader({
        overrides: {
            'assets_bundle:prefab/layer/LevelLayer': makeLayerPrefabFromScript('LevelLayer', FakeComp),
        },
    });
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);

    const firstPromise = lm.open(UIID.LevelLayer);
    const secondPromise = lm.open(UIID.LevelLayer);
    const second = await secondPromise;
    const first = await firstPromise;

    assert.equal(second, null);
    assert.ok(first);
    const loads = bundleCalls().filter(
        (call) => call.bundle === 'assets_bundle' && call.path === 'prefab/layer/LevelLayer'
    );
    assert.equal(loads.length, 1);
});

test('加载或 onAdded 抛错时返回 null 并输出 Failed to open', async () => {
    const errors: string[] = [];
    const originalError = console.error;
    console.error = (...args: any[]) => errors.push(args.join(' '));
    try {
        installDefaultBundleLoader({
            overrides: {
                'assets_bundle:prefab/layer/HomeLayer': makeCustomPrefab('HomeLayer', () => {
                    throw new Error('build failed');
                }),
                'assets_bundle:prefab/layer/LevelLayer': makeLayerPrefabFromScript('LevelLayer', FakeComp),
            },
        });
        const lm = LayerManager.instance;
        const canvas = createCanvas();
        lm.init(canvas);

        const failed = await lm.open(UIID.HomeLayer);
        assert.equal(failed, null);
        assert.ok(errors.some((line) => line.includes('Failed to open HomeLayer')));

        // onAdded 抛错同样被捕获
        const levelPrefab = makeLayerPrefabFromScript('LevelLayer', FakeComp);
        const originalBuild = levelPrefab.build;
        levelPrefab.build = () => {
            const node = originalBuild();
            (node.getComponent(BaseComp) as FakeComp).throwOnAdded = true;
            return node;
        };
        resetMock();
        installDefaultBundleLoader({
            overrides: { 'assets_bundle:prefab/layer/LevelLayer': levelPrefab },
        });
        lm.reset();
        lm.init(canvas);
        const failed2 = await lm.open(UIID.LevelLayer);
        assert.equal(failed2, null);
        assert.ok(errors.some((line) => line.includes('Failed to open LevelLayer')));
    } finally {
        console.error = originalError;
    }
});

test('close 调用 onRemoved 并销毁节点，重复 close 无副作用', async () => {
    installDefaultBundleLoader({
        overrides: {
            'assets_bundle:prefab/layer/HomeLayer': makeLayerPrefabFromScript('HomeLayer', FakeComp),
        },
    });
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);
    const node = await lm.open(UIID.HomeLayer, { x: 1 });
    const comp = node!.getComponent(BaseComp) as FakeComp;

    lm.close(UIID.HomeLayer);
    assert.equal(comp.removedCount, 1);
    assert.equal((node as any)._destroyed, true);
    assert.equal(canvas.getChildByName(LayerType.UI)!.children.includes(node!), false);

    lm.close(UIID.HomeLayer);
    assert.equal(comp.removedCount, 1);
});

test('closeAllPopups 只关闭 PopUp 与 Dialog 层界面，UI 层保留', async () => {
    installDefaultBundleLoader({
        overrides: {
            'assets_bundle:prefab/layer/HomeLayer': makeLayerPrefabFromScript('HomeLayer', FakeComp),
            'assets_bundle:prefab/popup/RankPopup': makeLayerPrefabFromScript('RankPopup', FakeComp),
            'assets_bundle:prefab/popup/ReminderCommonPopup': makeLayerPrefabFromScript('ReminderCommonPopup', FakeComp),
            'assets_bundle:prefab/popup/SetPopup': makeLayerPrefabFromScript('SetPopup', FakeComp),
        },
    });
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);

    const home = await lm.open(UIID.HomeLayer);
    const rank = await lm.open(UIID.RankPopup);
    const reminder = await lm.open(UIID.ReminderCommonPopup);
    const setPopup = await lm.open(UIID.SetPopup);

    lm.closeAllPopups();

    assert.equal((home as any)._destroyed, false);
    assert.ok(canvas.getChildByName(LayerType.UI)!.children.includes(home!));
    assert.equal((rank as any)._destroyed, true);
    assert.equal((reminder as any)._destroyed, true);
    assert.equal((setPopup as any)._destroyed, true);
    assert.equal(canvas.getChildByName(LayerType.PopUp)!.children.length, 0);
    assert.equal(canvas.getChildByName(LayerType.Dialog)!.children.length, 0);
});

test('registerFactory：open(GameLayer) 使用代码工厂节点，不请求 assets_bundle 的 GameLayer 预制体', async () => {
    installDefaultBundleLoader();
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);

    const created: FakeComp[] = [];
    lm.registerFactory(UIID.GameLayer, () => {
        const node = new Node('GameLayer');
        const comp = node.addComponent(FakeComp) as FakeComp;
        created.push(comp);
        return node;
    });

    const node = await lm.open(UIID.GameLayer, { level: 2 });

    assert.ok(node);
    assert.equal(node!.name, 'GameLayer');
    assert.equal(node!.parent, canvas.getChildByName(LayerType.UI));
    assert.equal(created.length, 1);
    assert.equal(created[0].uiId, UIID.GameLayer);
    assert.deepEqual(created[0].addedParams, [{ level: 2 }]);
    const calls = bundleCalls();
    assert.equal(
        calls.some((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/layer/GameLayer'),
        false
    );
});

test('toast 从 resources 加载 notify，设置文本并销毁；加载失败退化为 console.log', async () => {
    const created: Node[] = [];
    let capturedLabel: Label | null = null;
    const notifyPrefab = makeCustomPrefab('notify', () => {
        const root = new Node('notify');
        const labelNode = new Node('label');
        const label = labelNode.addComponent(Label) as Label;
        label.string = '';
        capturedLabel = label;
        root.addChild(labelNode);
        created.push(root);
        return root;
    });
    installDefaultBundleLoader({
        overrides: { 'resources:common/prefab/notify': notifyPrefab },
    });
    const lm = LayerManager.instance;
    const canvas = createCanvas();
    lm.init(canvas);

    await lm.toast('hello');

    assert.ok(
        bundleCalls().some((call) => call.bundle === 'resources' && call.path === 'common/prefab/notify')
    );
    assert.equal(created.length, 1);
    assert.equal(capturedLabel!.string, 'hello');
    assert.equal(created[0].getComponent(UIOpacity)!.opacity, 255);
    assert.equal((created[0] as any)._destroyed, true);

    // 加载失败：退化为 console.log 不抛错
    resetMock();
    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: any[]) => logs.push(args.join(' '));
    try {
        installDefaultBundleLoader({
            overrides: { 'resources:common/prefab/notify': new Error('notify missing') },
        });
        lm.init(createCanvas());
        await lm.toast('fallback message');
        assert.ok(logs.some((line) => line.includes('[Toast]') && line.includes('fallback message')));
    } finally {
        console.log = originalLog;
    }
});

test('不存在的 uiId：输出 Unknown UIID 并返回 null', async () => {
    installDefaultBundleLoader();
    const errors: string[] = [];
    const originalError = console.error;
    console.error = (...args: any[]) => errors.push(args.join(' '));
    try {
        const lm = LayerManager.instance;
        const canvas = createCanvas();
        lm.init(canvas);
        const node = await lm.open('NoSuchUI' as any);
        assert.equal(node, null);
        assert.ok(errors.some((line) => line.includes('Unknown UIID')));
        assert.equal(bundleCalls().length, 0);
    } finally {
        console.error = originalError;
    }
});
