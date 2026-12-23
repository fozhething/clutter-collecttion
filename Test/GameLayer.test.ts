/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Button, Label, Node, SpriteFrame, UITransform } from 'cc';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { UserData } from '../assets/scripts/core/UserData';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { bundleCalls, installDefaultBundleLoader, readLevelJson, resetMock, waitFor } from './helpers';

let originalLog: typeof console.log;
let originalError: typeof console.error;
let logs: string[];
let errors: string[];

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    logs = [];
    errors = [];
    originalLog = console.log;
    originalError = console.error;
    console.log = (...args: any[]) => {
        logs.push(args.join(' '));
    };
    console.error = (...args: any[]) => {
        errors.push(args.join(' '));
    };
});

afterEach(() => {
    console.log = originalLog;
    console.error = originalError;
});

function createLayer(): { root: Node; layer: GameLayer } {
    const root = new Node('Canvas');
    const layer = root.addComponent(GameLayer) as GameLayer;
    return { root, layer };
}

async function bootLayer(params?: { level?: number }): Promise<{ root: Node; layer: GameLayer }> {
    const created = createLayer();
    (created.layer as any).onLoad();
    await created.layer.onAdded(params);
    return created;
}

function labelOf(root: Node, nodeName: string): Label {
    const node = root.getChildByName(nodeName);
    assert.ok(node, `找不到节点 ${nodeName}`);
    const label = node.getComponent(Label);
    assert.ok(label, `节点 ${nodeName} 上没有 Label 组件`);
    return label;
}

function labelText(root: Node, nodeName: string): string {
    return labelOf(root, nodeName).string;
}

function statusColor(root: Node): { r: number; g: number; b: number; a: number } {
    const color = labelOf(root, 'StatusLabel').color;
    return { r: color.r, g: color.g, b: color.b, a: color.a };
}

function slotNodes(root: Node): Node[] {
    const basketRoot = root.getChildByName('BasketRoot');
    assert.ok(basketRoot, '找不到 BasketRoot');
    return basketRoot.children;
}

function slotTexts(root: Node): string[] {
    return slotNodes(root).map((slot) => {
        const label = slot.getChildByName('SlotLabel')?.getComponent(Label);
        assert.ok(label, `篮槽 ${slot.name} 缺少 SlotLabel`);
        return label.string;
    });
}

function itemsOf(root: Node): Node {
    const board = root.getChildByName('Board');
    assert.ok(board, '找不到 Board 节点');
    const stage = board.getChildByName('Stage');
    assert.ok(stage, '找不到 Stage 节点');
    const items = stage.getChildByName('Items');
    assert.ok(items, '找不到 Items 节点');
    return items;
}

function boardItemNames(root: Node): string[] {
    return itemsOf(root).children.map((child) => child.name);
}

function clickNode(root: Node, nodeName: string): Node {
    const node = root.getChildByName(nodeName);
    assert.ok(node, `找不到节点 ${nodeName}`);
    node.emit(Button.EventType.CLICK);
    return node;
}

function clickItemNode(root: Node, instanceId: string): Node {
    const items = itemsOf(root);
    const node = items.getChildByName(instanceId);
    assert.ok(node, `棋盘上找不到物品节点 ${instanceId}`);
    node.emit(Node.EventType.TOUCH_END);
    return node;
}

function bgCallPaths(): string[] {
    return bundleCalls()
        .filter((call) => call.type === SpriteFrame && call.path.includes('/gamebg/'))
        .map((call) => call.path);
}

test('onAdded() 不带参数默认进入第 1 关：真实标题、订单、5 个空篮槽与 25 个物品', async () => {
    installDefaultBundleLoader();

    const { root, layer } = await bootLayer();

    assert.equal(layer.uiId, null);
    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：我的书房');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：杂志 0/5  |  照片 0/5');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.equal(labelText(root, 'StatusLabel'), '');
    assert.deepEqual(slotTexts(root), ['空', '空', '空', '空', '空']);
    assert.equal(slotNodes(root).length, 5);

    const firstSlot = slotNodes(root)[0];
    const lastSlot = slotNodes(root)[4];
    assert.equal(firstSlot.getComponent(UITransform)!.contentSize.width, 126);
    assert.equal(firstSlot.position.x, -276);
    assert.equal(lastSlot.position.x, 276);

    assert.equal(boardItemNames(root).length, 25);
    assert.ok(!/pencil|candy|文具桌/.test(labelText(root, 'OrderLabel')));
    const calls = bundleCalls();
    const configPaths = calls.filter((call) => call.bundle === 'config').map((call) => call.path);
    assert.deepEqual(configPaths.slice(0, 5), [
        'json/levelconfig',
        'json/itemtype',
        'json/itemeffect',
        'json/albumphoto',
        'json/level/level_1',
    ]);
    assert.ok(bgCallPaths().includes('texture/gamebg/1/spriteFrame'));
    assert.ok(calls.some((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/type/103-2'));
    assert.ok(logs.some((line) => line.includes('已进入第 1 关「我的书房」')));
});

test('存在“返回首页”按钮：点击后关闭 GameLayer 并打开 HomeLayer', async () => {
    installDefaultBundleLoader();
    const { root, layer } = await bootLayer();
    const button = root.getChildByName('Button_返回首页');
    assert.ok(button, '应存在 Button_返回首页 节点');
    assert.ok(button.getComponent(Button), '返回首页按钮应带 Button 组件');
    assert.equal(root.getChildByName('Button_第 1 关'), null);
    assert.equal(root.getChildByName('Button_第 2 关'), null);

    const lm = LayerManager.instance;
    lm.init(root);
    (layer as any).uiId = UIID.GameLayer;
    const opened: UIID[] = [];
    const closed: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push(id);
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        clickNode(root, 'Button_返回首页');
        assert.deepEqual(closed, [UIID.GameLayer]);
        assert.deepEqual(opened, [UIID.HomeLayer]);
    } finally {
        lm.open = originalOpen;
        lm.close = originalClose;
    }
});

test('第 1 关点击杂志：订单变为 1/5、节点销毁、提示已交付：杂志', async () => {
    installDefaultBundleLoader();
    const { root } = await bootLayer();
    const raw = readLevelJson(1);
    const index = raw.content.findIndex((item: any) => item.id.startsWith('422-'));
    const instanceId = `${raw.content[index].id}#${index}`;

    const node = clickItemNode(root, instanceId);

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：杂志 1/5  |  照片 0/5');
    assert.equal(labelText(root, 'StatusLabel'), '已交付：杂志');
    assert.deepEqual(statusColor(root), { r: 120, g: 110, b: 100, a: 255 });
    assert.equal(boardItemNames(root).length, 24);
    assert.equal(boardItemNames(root).includes(instanceId), false);
    assert.equal((node as any)._destroyed, true);
    node.emit(Node.EventType.TOUCH_END);
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：杂志 1/5  |  照片 0/5');
    assert.equal(labelText(root, 'StatusLabel'), '已交付：杂志');
});

test('第 1 关点击非激活订单分类（衣物）进入暂存篮，槽位显示中文分类名', async () => {
    installDefaultBundleLoader();
    const { root } = await bootLayer();

    clickItemNode(root, '103-2#0');

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：杂志 0/5  |  照片 0/5');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：衣物（1/5）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/5');
    assert.deepEqual(slotTexts(root), ['衣物', '空', '空', '空', '空']);
    assert.equal(boardItemNames(root).length, 24);
    assert.equal(boardItemNames(root).includes('103-2#0'), false);
});

test('enterLevel(2) 显示真实第 2 关，切回第 1 关恢复初始且旧节点销毁', async () => {
    installDefaultBundleLoader();
    const { root, layer } = await bootLayer();
    const oldLevel1Nodes = [...itemsOf(root).children];
    assert.equal(oldLevel1Nodes.length, 25);

    await layer.enterLevel(2);

    assert.equal(labelText(root, 'TitleLabel'), '第 2 关：谁的房间');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：蒸笼 0/4  |  书籍 0/4');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.deepEqual(slotTexts(root), ['空', '空', '空', '空', '空']);
    assert.equal(boardItemNames(root).length, 39);
    assert.equal(labelText(root, 'StatusLabel'), '');
    assert.ok(bgCallPaths().includes('texture/gamebg/2/spriteFrame'));
    for (const node of oldLevel1Nodes) {
        assert.equal((node as any)._destroyed, true, `旧物品 ${node.name} 应被销毁`);
    }

    const level2Nodes = [...itemsOf(root).children];
    await layer.enterLevel(1);
    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：我的书房');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：杂志 0/5  |  照片 0/5');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.deepEqual(slotTexts(root), ['空', '空', '空', '空', '空']);
    assert.equal(boardItemNames(root).length, 25);
    for (const node of level2Nodes) {
        assert.equal((node as any)._destroyed, true, `第 2 关旧物品 ${node.name} 应被销毁`);
    }
});

test('进入不存在的关卡（99）：显示可定位错误，当前画面不变，随后仍可正常切关', async () => {
    installDefaultBundleLoader({ omitLevelFiles: [99] });
    const { root, layer } = await bootLayer();
    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：我的书房');

    await layer.enterLevel(99);

    const status = labelText(root, 'StatusLabel');
    assert.match(status, /关卡加载失败（levelId=99）/);
    assert.match(status, /levelId=99/);
    assert.deepEqual(statusColor(root), { r: 180, g: 60, b: 50, a: 255 });
    assert.ok(errors.some((line) => line.includes('levelId=99')));
    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：我的书房');
    assert.equal(boardItemNames(root).length, 25);

    await layer.enterLevel(2);
    assert.equal(labelText(root, 'TitleLabel'), '第 2 关：谁的房间');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：蒸笼 0/4  |  书籍 0/4');
    assert.equal(boardItemNames(root).length, 39);
    assert.equal(labelText(root, 'StatusLabel'), '');
});

test('切关竞态保护：旧关卡物品资源晚返回时不会覆盖新关卡画面', async () => {
    installDefaultBundleLoader({
        delay: (_bundle: string, path: string) => (path === 'prefab/type/103-2' ? 80 : 0),
    });
    const { root, layer } = await bootLayer();
    const beforeCount = bundleCalls().filter(
        (call) => call.bundle === 'assets_bundle' && call.path === 'prefab/type/103-2'
    ).length;

    const slowPromise = layer.enterLevel(1);
    await waitFor(
        () =>
            bundleCalls().filter((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/type/103-2')
                .length > beforeCount,
        '旧的第 1 关未开始加载物品'
    );
    const fastPromise = layer.enterLevel(2);
    await Promise.all([slowPromise, fastPromise]);

    assert.equal(labelText(root, 'TitleLabel'), '第 2 关：谁的房间');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：蒸笼 0/4  |  书籍 0/4');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.equal(boardItemNames(root).length, 39);
    assert.equal(labelText(root, 'StatusLabel'), '');
});

test('onRemoved 后未完成的 enterLevel 结果不会写回已关闭页面', async () => {
    installDefaultBundleLoader({
        delay: (bundle: string, path: string) =>
            bundle === 'config' && path === 'json/level/level_2' ? 60 : 0,
    });
    const { root, layer } = await bootLayer();
    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：我的书房');

    const pending = layer.enterLevel(2);
    layer.onRemoved();
    await pending;

    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：我的书房');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：杂志 0/5  |  照片 0/5');
    assert.equal(boardItemNames(root).length, 25);
});

function makeCustomWinLevel(): any {
    return {
        bgPosX: 0,
        bg: '1',
        levelName: '闭环测试',
        order: [
            { type: 1, count: 1 },
            { type: 2, count: 1 },
            { type: 3, count: 1 },
        ],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '2-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '4-1', x: 0, y: 0 },
        ],
    };
}

test('自定义小关卡：订单完成补位、暂存篮自动抵扣、通关及胜后点击无效', async () => {
    installDefaultBundleLoader({ customLevels: { 90: makeCustomWinLevel() }, prefabForMissing: true });
    const { root, layer } = await bootLayer({ level: 90 });

    assert.equal(labelText(root, 'TitleLabel'), '第 90 关：闭环测试');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：长裤 0/1  |  交通玩具 0/1');
    assert.deepEqual(boardItemNames(root), ['1-1#0', '2-1#1', '3-1#2', '4-1#3']);
    assert.ok(!/pencil|candy/.test(labelText(root, 'OrderLabel')));

    clickItemNode(root, '3-1#2');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：毛绒玩偶（1/5）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/5');
    assert.deepEqual(slotTexts(root), ['毛绒玩偶', '空', '空', '空', '空']);

    clickItemNode(root, '1-1#0');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：交通玩具 0/1');
    assert.equal(labelText(root, 'StatusLabel'), '订单完成：长裤、毛绒玩偶');
    assert.deepEqual(statusColor(root), { r: 60, g: 140, b: 80, a: 255 });
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.deepEqual(slotTexts(root), ['空', '空', '空', '空', '空']);
    assert.deepEqual(boardItemNames(root), ['2-1#1', '4-1#3']);

    clickItemNode(root, '2-1#1');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：无');
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
    assert.deepEqual(statusColor(root), { r: 60, g: 140, b: 80, a: 255 });
    assert.deepEqual(boardItemNames(root), ['4-1#3']);

    clickItemNode(root, '4-1#3');
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：无');
    assert.deepEqual(boardItemNames(root), ['4-1#3']);

    await layer.enterLevel(90);
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：长裤 0/1  |  交通玩具 0/1');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.equal(labelText(root, 'StatusLabel'), '');
    assert.deepEqual(boardItemNames(root), ['1-1#0', '2-1#1', '3-1#2', '4-1#3']);
});

test('自定义小关卡：暂存篮填满后点击不匹配物品判负，失败后点击无效，切关重置', async () => {
    const failLevel = {
        bgPosX: 0,
        bg: '1',
        levelName: '失败测试',
        order: [
            { type: 1, count: 1 },
            { type: 2, count: 1 },
        ],
        content: [
            { id: '3-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '1-1', x: 0, y: 0 },
        ],
    };
    installDefaultBundleLoader({ customLevels: { 90: failLevel }, prefabForMissing: true });
    const { root, layer } = await bootLayer({ level: 90 });

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：长裤 0/1  |  交通玩具 0/1');
    for (let i = 0; i < 5; i++) {
        clickItemNode(root, `3-1#${i}`);
    }
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：5/5');
    assert.deepEqual(slotTexts(root), ['毛绒玩偶', '毛绒玩偶', '毛绒玩偶', '毛绒玩偶', '毛绒玩偶']);
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：毛绒玩偶（5/5）');

    const failedNode = clickItemNode(root, '3-1#5');
    assert.equal(labelText(root, 'StatusLabel'), '暂存篮已满，挑战失败');
    assert.deepEqual(statusColor(root), { r: 180, g: 60, b: 50, a: 255 });
    assert.equal((failedNode as any)._destroyed, true);
    assert.deepEqual(boardItemNames(root), ['1-1#6']);
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：5/5');
    assert.deepEqual(slotTexts(root), ['毛绒玩偶', '毛绒玩偶', '毛绒玩偶', '毛绒玩偶', '毛绒玩偶']);

    const remaining = clickItemNode(root, '1-1#6');
    assert.deepEqual(boardItemNames(root), ['1-1#6']);
    assert.equal((remaining as any)._destroyed, false);
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：长裤 0/1  |  交通玩具 0/1');
    assert.equal(labelText(root, 'StatusLabel'), '暂存篮已满，挑战失败');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：5/5');

    await layer.enterLevel(90);
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：长裤 0/1  |  交通玩具 0/1');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/5');
    assert.deepEqual(slotTexts(root), ['空', '空', '空', '空', '空']);
    assert.equal(labelText(root, 'StatusLabel'), '');
    assert.equal(boardItemNames(root).length, 7);
    clickItemNode(root, '3-1#0');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：毛绒玩偶（1/5）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/5');
});

test('通关后推进 UserData 进度并派发事件，胜利后继续点击不重复推进', async () => {
    const custom = {
        bgPosX: 0,
        bg: '1',
        levelName: '通关进度测试',
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '2-1', x: 0, y: 0 },
        ],
    };
    installDefaultBundleLoader({ customLevels: { 1: custom }, prefabForMissing: true });
    let progressEvents = 0;
    const onProgress = () => {
        progressEvents++;
    };
    EventManager.instance.on(GameEvent.LEVEL_PROGRESS_CHANGED, onProgress);
    try {
        const { root } = await bootLayer();
        assert.equal(UserData.instance.data.currentLevel, 1);
        assert.equal(UserData.instance.data.maxUnlockedLevel, 1);

        clickItemNode(root, '1-1#0');
        assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
        assert.equal(UserData.instance.data.maxUnlockedLevel, 2);
        assert.equal(UserData.instance.data.currentLevel, 2);
        assert.equal(progressEvents, 1);

        // win 后继续点击不再改变用户数据，也不重复派发
        clickItemNode(root, '2-1#1');
        assert.equal(UserData.instance.data.maxUnlockedLevel, 2);
        assert.equal(UserData.instance.data.currentLevel, 2);
        assert.equal(progressEvents, 1);
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_PROGRESS_CHANGED, onProgress);
    }
});
