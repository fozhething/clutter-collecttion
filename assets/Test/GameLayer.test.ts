/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Button, JsonAsset, Label, Node, Prefab, ResolutionPolicy } from 'cc';
import { GameLayer } from '../scripts/GameLayer';
import {
    getMock,
    installDefaultLoader,
    loadCalls,
    makeItemPrefab,
    makeJsonAsset,
    readLevelJson,
    resetMock,
    waitFor,
} from './helpers';

let originalLog: typeof console.log;
let originalError: typeof console.error;
let logs: string[];
let errors: string[];

beforeEach(() => {
    resetMock();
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

async function bootLayer(): Promise<{ root: Node; layer: GameLayer }> {
    const created = createLayer();
    (created.layer as any).onLoad();
    await (created.layer as any).start();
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

function slotTexts(root: Node): string[] {
    const basketRoot = root.getChildByName('BasketRoot');
    assert.ok(basketRoot, '找不到 BasketRoot');
    return basketRoot.children.map((slot) => {
        const label = slot.getChildByName('SlotLabel')?.getComponent(Label);
        assert.ok(label, `篮槽 ${slot.name} 缺少 SlotLabel`);
        return label.string;
    });
}

function boardItemNames(root: Node): string[] {
    const board = root.getChildByName('Board');
    assert.ok(board, '找不到 Board');
    return board.children.map((child) => child.name);
}

function boardNodeOf(root: Node): Node {
    const board = root.getChildByName('Board');
    assert.ok(board, '找不到 Board');
    return board;
}

function clickButton(root: Node, buttonName: string): void {
    const node = root.getChildByName(buttonName);
    assert.ok(node, `找不到按钮 ${buttonName}`);
    node.emit(Button.EventType.CLICK);
}

test('启动后默认进入第 1 关：显示标题、订单 0/2、空篮槽和按配置摆放的四个物品', async () => {
    installDefaultLoader();

    const { root } = await bootLayer();

    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：文具桌');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/2');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');
    assert.deepEqual(slotTexts(root), ['空', '空']);
    assert.deepEqual(boardItemNames(root), ['p1', 'p2', 'e1', 'r1']);
    assert.equal(labelText(root, 'StatusLabel'), '');

    // 物品位置、外观文本与真实 level_1.json 一致
    const level1 = readLevelJson(1);
    const board = boardNodeOf(root);
    level1.content.forEach((item: any, index: number) => {
        const node = board.children[index];
        assert.equal(node.name, item.instanceId);
        assert.equal(node.position.x, item.x);
        assert.equal(node.position.y, item.y);
        assert.equal(node.scale.x, item.scaleX ?? 1);
        assert.equal(node.angle, item.angle ?? 0);
        const label = node.getChildByName('label')!.getComponent(Label)!;
        assert.equal(label.string, item.assetId);
    });

    // 加载顺序：先物品预制体，再第 1 关配置
    const calls = loadCalls();
    assert.deepEqual(
        calls.map((call) => call.path),
        ['prefab/Item', 'levels/level_1']
    );
    assert.equal(calls[0].type, Prefab);
    assert.equal(calls[1].type, JsonAsset);
    assert.ok(logs.some((line) => line.includes('已进入第 1 关「文具桌」')));
});

test('点击“第 2 关”按钮切到第 2 关：标题、订单、篮槽与物品全部刷新，旧节点销毁', async () => {
    installDefaultLoader();
    const { root } = await bootLayer();

    const board = boardNodeOf(root);
    const oldItems = [...board.children];
    const oldSlots = [...root.getChildByName('BasketRoot')!.children];
    assert.equal(oldItems.length, 4);
    assert.equal(oldSlots.length, 2);

    const level2Button = root.getChildByName('Button_第 2 关');
    assert.ok(level2Button, '找不到第 2 关按钮');
    assert.ok(level2Button.getComponent(Button), '按钮节点缺少 Button 组件');

    clickButton(root, 'Button_第 2 关');
    await waitFor(() => labelText(root, 'TitleLabel') === '第 2 关：零食桌', '点击第 2 关后标题未刷新');

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：糖果 0/2  |  曲奇 0/1');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/3');
    assert.deepEqual(slotTexts(root), ['空', '空', '空']);
    assert.deepEqual(boardItemNames(root), ['c1', 'c2', 'k1', 'j1', 'c3', 'k2', 'j2']);
    assert.equal(labelText(root, 'StatusLabel'), '');

    // 第 1 关的旧物品与旧篮槽都被清理
    for (const item of oldItems) {
        assert.equal((item as any)._destroyed, true, `旧物品 ${item.name} 应被销毁`);
    }
    for (const slot of oldSlots) {
        assert.equal((slot as any)._destroyed, true, `旧篮槽 ${slot.name} 应被销毁`);
    }

    // 第 2 关配置中的缩放、角度、坐标生效
    const first = board.children[0];
    assert.equal(first.name, 'c1');
    assert.deepEqual({ x: first.scale.x, y: first.scale.y }, { x: 1.15, y: 1.15 });
    assert.equal(first.angle, -12);
    assert.deepEqual({ x: first.position.x, y: first.position.y }, { x: -220, y: 80 });
});

test('依次进入第 1 关 → 第 2 关 → 第 1 关：画面与当前配置一致且不叠加', async () => {
    installDefaultLoader();
    const { root } = await bootLayer();

    clickButton(root, 'Button_第 2 关');
    await waitFor(() => labelText(root, 'TitleLabel') === '第 2 关：零食桌', '未切换到第 2 关');
    assert.equal(boardItemNames(root).length, 7);

    clickButton(root, 'Button_第 1 关');
    await waitFor(() => labelText(root, 'TitleLabel') === '第 1 关：文具桌', '未切回第 1 关');

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/2');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');
    assert.deepEqual(slotTexts(root), ['空', '空']);
    assert.deepEqual(boardItemNames(root), ['p1', 'p2', 'e1', 'r1']);
    assert.equal(boardNodeOf(root).children.length, 4);
    assert.equal(root.getChildByName('BasketRoot')!.children.length, 2);
});

test('重复进入同一关不会叠加物品、订单或篮槽', async () => {
    installDefaultLoader();
    const { root, layer } = await bootLayer();

    await layer.enterLevel(1);
    await layer.enterLevel(1);
    await layer.enterLevel(1);

    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：文具桌');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/2');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');
    assert.deepEqual(slotTexts(root), ['空', '空']);
    assert.deepEqual(boardItemNames(root), ['p1', 'p2', 'e1', 'r1']);
    assert.equal(boardNodeOf(root).children.length, 4);
    assert.equal(root.getChildByName('BasketRoot')!.children.length, 2);
    assert.equal(labelText(root, 'StatusLabel'), '');
});

test('进入不存在的关卡时显示可定位的错误，画面保持原样，随后仍可进入有效关卡', async () => {
    installDefaultLoader();
    const { root, layer } = await bootLayer();

    await layer.enterLevel(99);

    const status = labelOf(root, 'StatusLabel');
    assert.match(status.string, /关卡加载失败（levelId=99）/);
    assert.match(status.string, /levelId=99/);
    assert.deepEqual({ r: status.color.r, g: status.color.g, b: status.color.b }, { r: 180, g: 60, b: 50 });
    assert.ok(errors.some((line) => line.includes('levelId=99')), '应通过 console.error 输出可定位日志');

    // 失败后画面仍保持第 1 关，没有被破坏
    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：文具桌');
    assert.deepEqual(boardItemNames(root), ['p1', 'p2', 'e1', 'r1']);

    // 随后进入有效关卡仍正常
    await layer.enterLevel(2);
    assert.equal(labelText(root, 'TitleLabel'), '第 2 关：零食桌');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：糖果 0/2  |  曲奇 0/1');
    assert.deepEqual(boardItemNames(root), ['c1', 'c2', 'k1', 'j1', 'c3', 'k2', 'j2']);
    assert.equal(labelText(root, 'StatusLabel'), '');
});

test('加载期间连续切关：较早请求后返回时不会覆盖最新画面', async () => {
    const pendingLevels: Array<{ levelId: number; cb: (err: Error | null, asset: any) => void }> = [];
    getMock().setLoadHandler((reqPath: string, type: any, cb: any) => {
        if (type === Prefab) {
            queueMicrotask(() => cb(null, makeItemPrefab()));
            return;
        }
        const matched = /^levels\/level_(\d+)$/.exec(reqPath);
        assert.ok(matched, `意外的资源请求：${reqPath}`);
        pendingLevels.push({ levelId: Number(matched[1]), cb });
    });

    const { root, layer } = createLayer();
    (layer as any).onLoad();
    const startPromise = (layer as any).start();

    await waitFor(() => pendingLevels.length === 1 && pendingLevels[0].levelId === 1, '第 1 关请求未发出');
    const staleRequest = pendingLevels[0];

    // 第 1 关尚未返回时，用户点击第 2 关
    const secondPromise = layer.enterLevel(2);
    await waitFor(() => pendingLevels.length === 2 && pendingLevels[1].levelId === 2, '第 2 关请求未发出');
    const latestRequest = pendingLevels[1];

    // 新请求先返回 → 画面切到第 2 关
    latestRequest.cb(null, makeJsonAsset(readLevelJson(2)));
    await secondPromise;
    assert.equal(labelText(root, 'TitleLabel'), '第 2 关：零食桌');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：糖果 0/2  |  曲奇 0/1');
    assert.deepEqual(boardItemNames(root), ['c1', 'c2', 'k1', 'j1', 'c3', 'k2', 'j2']);

    // 旧的第 1 关请求后返回 → 必须被丢弃，不能覆盖第 2 关
    staleRequest.cb(null, makeJsonAsset(readLevelJson(1)));
    await startPromise;

    assert.equal(labelText(root, 'TitleLabel'), '第 2 关：零食桌');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：糖果 0/2  |  曲奇 0/1');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/3');
    assert.deepEqual(slotTexts(root), ['空', '空', '空']);
    assert.deepEqual(boardItemNames(root), ['c1', 'c2', 'k1', 'j1', 'c3', 'k2', 'j2']);
    assert.equal(labelText(root, 'StatusLabel'), '');
});

test('物品预制体加载失败时显示初始化失败，且不会继续请求关卡', async () => {
    getMock().setLoadHandler((_reqPath: string, type: any, cb: any) => {
        queueMicrotask(() => cb(new Error('模拟加载失败'), type === Prefab ? null : makeJsonAsset(readLevelJson(1))));
    });

    const { root, layer } = createLayer();
    (layer as any).onLoad();
    await (layer as any).start();

    const status = labelText(root, 'StatusLabel');
    assert.match(status, /初始化失败/);
    assert.match(status, /prefab\/Item/);
    assert.equal(labelText(root, 'TitleLabel'), '');
    assert.equal(boardItemNames(root).length, 0);
    assert.deepEqual(
        loadCalls().map((call) => call.path),
        ['prefab/Item']
    );
    assert.ok(errors.length > 0);
});

test('篮子容量为 0 时不生成篮槽；未配置的订单分类直接显示 type 原值', async () => {
    getMock().setLoadHandler((_reqPath: string, type: any, cb: any) => {
        if (type === Prefab) {
            queueMicrotask(() => cb(null, makeItemPrefab()));
            return;
        }
        const customLevel = {
            levelId: 3,
            levelName: '测试关',
            activeOrderSlots: 1,
            basketCapacity: 0,
            orders: [{ type: 'mystery', count: 3 }],
            content: [{ instanceId: 'm1', type: 'mystery', assetId: 'mystery', x: 5, y: 6 }],
        };
        queueMicrotask(() => cb(null, makeJsonAsset(customLevel)));
    });

    const { root } = await bootLayer();

    assert.equal(labelText(root, 'TitleLabel'), '第 3 关：测试关');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：mystery 0/3');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/0');
    assert.deepEqual(slotTexts(root), []);
    assert.deepEqual(boardItemNames(root), ['m1']);
});

test('onLoad 按窗口比例设置设计分辨率', () => {
    // 宽屏窗口（如桌面浏览器）→ 等比完整展示
    getMock().screen.windowSize = { width: 1920, height: 1080 };
    const first = createLayer();
    (first.layer as any).onLoad();
    assert.deepEqual(getMock().view.designResolution, {
        width: 720,
        height: 1560,
        policy: ResolutionPolicy.SHOW_ALL,
    });

    // 竖屏且与设计比例一致 → 固定宽度
    resetMock();
    getMock().screen.windowSize = { width: 720, height: 1560 };
    const second = createLayer();
    (second.layer as any).onLoad();
    assert.deepEqual(getMock().view.designResolution, {
        width: 720,
        height: 1560,
        policy: ResolutionPolicy.FIXED_WIDTH,
    });
});

// ===================== 第二阶段：点击与收集闭环 =====================

function statusColor(root: Node): { r: number; g: number; b: number; a: number } {
    const color = labelOf(root, 'StatusLabel').color;
    return { r: color.r, g: color.g, b: color.b, a: color.a };
}

function clickItemNode(root: Node, instanceId: string): Node {
    const board = boardNodeOf(root);
    const node = board.getChildByName(instanceId);
    assert.ok(node, `棋盘上找不到物品节点 ${instanceId}`);
    node.emit(Node.EventType.TOUCH_END);
    return node;
}

function makeClosureLevel(levelId = 1): any {
    return {
        levelId,
        levelName: '闭环测试',
        activeOrderSlots: 1,
        basketCapacity: 1,
        orders: [
            { type: 'pencil', count: 1 },
            { type: 'eraser', count: 1 },
        ],
        content: [
            { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
            { instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: 0, y: 0 },
            { instanceId: 'r1', type: 'ruler', assetId: 'ruler', x: 0, y: 0 },
        ],
    };
}

function installCustomLevelLoader(level: any): void {
    getMock().setLoadHandler((reqPath: string, type: any, cb: any) => {
        if (type === Prefab && reqPath === 'prefab/Item') {
            queueMicrotask(() => cb(null, makeItemPrefab()));
            return;
        }
        if (type === JsonAsset) {
            queueMicrotask(() => cb(null, makeJsonAsset(JSON.parse(JSON.stringify(level)))));
            return;
        }
        queueMicrotask(() => cb(new Error(`mock 找不到资源 ${reqPath}`), null));
    });
}

test('第 1 关点击 p1：订单变为 1/2、节点销毁、提示已交付，重复点击已销毁 id 无变化', async () => {
    installDefaultLoader();
    const { root, layer } = await bootLayer();
    const board = boardNodeOf(root);

    const p1Node = clickItemNode(root, 'p1');

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 1/2');
    assert.deepEqual(boardItemNames(root), ['p2', 'e1', 'r1']);
    assert.equal(board.children.includes(p1Node), false);
    assert.equal((p1Node as any)._destroyed, true);
    assert.equal(p1Node.parent, null);
    assert.equal(labelText(root, 'StatusLabel'), '已交付：铅笔');
    assert.deepEqual(statusColor(root), { r: 120, g: 110, b: 100, a: 255 });
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');

    // 重复点击已销毁物品：节点事件与直接回调都不应改变界面
    p1Node.emit(Node.EventType.TOUCH_END);
    (layer as any)._handleItemClick('p1');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 1/2');
    assert.deepEqual(boardItemNames(root), ['p2', 'e1', 'r1']);
    assert.equal(labelText(root, 'StatusLabel'), '已交付：铅笔');
    assert.ok(logs.some((line) => line.includes('p1') && line.includes('order') && line.includes('playing')));
});

test('第 1 关完整通关：暂存、交付、连续自动抵扣后显示通关成功', async () => {
    installDefaultLoader();
    const { root } = await bootLayer();

    clickItemNode(root, 'e1');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：橡皮（1/2）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/2');
    assert.deepEqual(slotTexts(root), ['eraser', '空']);
    assert.deepEqual(boardItemNames(root), ['p1', 'p2', 'r1']);
    assert.deepEqual(statusColor(root), { r: 120, g: 110, b: 100, a: 255 });

    clickItemNode(root, 'r1');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：尺子（2/2）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：2/2');
    assert.deepEqual(slotTexts(root), ['eraser', 'ruler']);
    assert.deepEqual(boardItemNames(root), ['p1', 'p2']);

    clickItemNode(root, 'p1');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 1/2');
    assert.equal(labelText(root, 'StatusLabel'), '已交付：铅笔');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：2/2');
    assert.deepEqual(boardItemNames(root), ['p2']);

    const p2Node = clickItemNode(root, 'p2');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：无');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');
    assert.deepEqual(slotTexts(root), ['空', '空']);
    assert.deepEqual(boardItemNames(root), []);
    assert.equal((p2Node as any)._destroyed, true);
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
    assert.deepEqual(statusColor(root), { r: 60, g: 140, b: 80, a: 255 });
    assert.equal(errors.length, 0);
    assert.ok(logs.some((line) => line.includes('p2') && line.includes('win')));
});

test('失败流程：先点 e1 进篮，再点 r1 触发失败；失败后继续点击无变化', async () => {
    installCustomLevelLoader(makeClosureLevel(1));
    const { root } = await bootLayer();
    const board = boardNodeOf(root);

    clickItemNode(root, 'e1');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：橡皮（1/1）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/1');
    assert.deepEqual(slotTexts(root), ['eraser']);
    assert.deepEqual(boardItemNames(root), ['p1', 'r1']);

    const r1Node = clickItemNode(root, 'r1');
    assert.equal(labelText(root, 'StatusLabel'), '暂存篮已满，挑战失败');
    assert.deepEqual(statusColor(root), { r: 180, g: 60, b: 50, a: 255 });
    assert.equal((r1Node as any)._destroyed, true);
    assert.deepEqual(boardItemNames(root), ['p1']);
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/1');
    assert.deepEqual(slotTexts(root), ['eraser']);
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/1');

    // 失败后继续点击棋盘剩余物品：无任何变化
    clickItemNode(root, 'p1');
    assert.deepEqual(boardItemNames(root), ['p1']);
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/1');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/1');
    assert.deepEqual(slotTexts(root), ['eraser']);
    assert.equal(labelText(root, 'StatusLabel'), '暂存篮已满，挑战失败');
    assert.equal(board.children.includes(board.getChildByName('p1')!), true);
});

test('切关重置：失败后调用 enterLevel(1)，订单、暂存篮、提示与物品恢复初始并可重新点击', async () => {
    installCustomLevelLoader(makeClosureLevel(1));
    const { root, layer } = await bootLayer();

    clickItemNode(root, 'e1');
    clickItemNode(root, 'r1');
    assert.equal(labelText(root, 'StatusLabel'), '暂存篮已满，挑战失败');

    await layer.enterLevel(1);

    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：闭环测试');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/1');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/1');
    assert.deepEqual(slotTexts(root), ['空']);
    assert.deepEqual(boardItemNames(root), ['p1', 'e1', 'r1']);
    assert.equal(labelText(root, 'StatusLabel'), '');
    assert.deepEqual(statusColor(root), { r: 120, g: 110, b: 100, a: 255 });

    // 重置后可以重新开始点击
    clickItemNode(root, 'e1');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：橡皮（1/1）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/1');
    assert.deepEqual(slotTexts(root), ['eraser']);
    assert.deepEqual(boardItemNames(root), ['p1', 'r1']);
});

test('通关后重新进入关卡：订单、篮子、提示与物品恢复初始并可重新点击', async () => {
    installDefaultLoader();
    const { root, layer } = await bootLayer();

    clickItemNode(root, 'e1');
    clickItemNode(root, 'r1');
    clickItemNode(root, 'p1');
    clickItemNode(root, 'p2');
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');

    await layer.enterLevel(1);

    assert.equal(labelText(root, 'TitleLabel'), '第 1 关：文具桌');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：铅笔 0/2');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');
    assert.deepEqual(slotTexts(root), ['空', '空']);
    assert.deepEqual(boardItemNames(root), ['p1', 'p2', 'e1', 'r1']);
    assert.equal(labelText(root, 'StatusLabel'), '');

    clickItemNode(root, 'e1');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：橡皮（1/2）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/2');
});

test('订单完成但未胜利时提示订单完成及中文名，颜色为 success', async () => {
    installCustomLevelLoader({
        levelId: 91,
        levelName: '订单完成测试',
        activeOrderSlots: 1,
        basketCapacity: 2,
        orders: [
            { type: 'pencil', count: 1 },
            { type: 'eraser', count: 1 },
        ],
        content: [
            { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
            { instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: 0, y: 0 },
        ],
    });
    const { root } = await bootLayer();

    clickItemNode(root, 'p1');

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：橡皮 0/1');
    assert.equal(labelText(root, 'StatusLabel'), '订单完成：铅笔');
    assert.deepEqual(statusColor(root), { r: 60, g: 140, b: 80, a: 255 });
    assert.deepEqual(boardItemNames(root), ['e1']);
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');

    clickItemNode(root, 'e1');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：无');
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
});

test('第 2 关：两个激活订单并排显示，非激活物品进暂存篮，订单完成后自动抵扣', async () => {
    installDefaultLoader();
    const { root } = await bootLayer();

    clickButton(root, 'Button_第 2 关');
    await waitFor(() => labelText(root, 'TitleLabel') === '第 2 关：零食桌', '未切换到第 2 关');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：糖果 0/2  |  曲奇 0/1');

    // 果汁不是当前激活订单（糖果、曲奇），先进入暂存篮
    clickItemNode(root, 'j1');
    assert.equal(labelText(root, 'StatusLabel'), '已暂存：果汁（1/3）');
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：1/3');
    assert.deepEqual(slotTexts(root), ['juice', '空', '空']);
    assert.deepEqual(boardItemNames(root), ['c1', 'c2', 'k1', 'c3', 'k2', 'j2']);

    clickItemNode(root, 'c1');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：糖果 1/2  |  曲奇 0/1');
    assert.equal(labelText(root, 'StatusLabel'), '已交付：糖果');
    assert.deepEqual(boardItemNames(root), ['c2', 'k1', 'c3', 'k2', 'j2']);

    // c2 完成糖果订单：曲奇/果汁补位，暂存篮中的果汁自动抵扣并完成果汁订单
    clickItemNode(root, 'c2');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：曲奇 0/1');
    assert.equal(labelText(root, 'StatusLabel'), '订单完成：糖果、果汁');
    assert.deepEqual(statusColor(root), { r: 60, g: 140, b: 80, a: 255 });
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/3');
    assert.deepEqual(slotTexts(root), ['空', '空', '空']);
    assert.deepEqual(boardItemNames(root), ['k1', 'c3', 'k2', 'j2']);

    clickItemNode(root, 'k1');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：无');
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
    assert.deepEqual(boardItemNames(root), ['c3', 'k2', 'j2']);
});

test('一次点击连续完成多个订单且未胜利时，提示用顿号连接订单中文名', async () => {
    installCustomLevelLoader({
        levelId: 92,
        levelName: '连续完成测试',
        activeOrderSlots: 1,
        basketCapacity: 2,
        orders: [
            { type: 'pencil', count: 1 },
            { type: 'eraser', count: 1 },
            { type: 'ruler', count: 1 },
            { type: 'ruler', count: 1 },
        ],
        content: [
            { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
            { instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: 0, y: 0 },
            { instanceId: 'r1', type: 'ruler', assetId: 'ruler', x: 0, y: 0 },
            { instanceId: 'r2', type: 'ruler', assetId: 'ruler', x: 0, y: 0 },
        ],
    });
    const { root } = await bootLayer();

    clickItemNode(root, 'e1');
    clickItemNode(root, 'r1');
    clickItemNode(root, 'p1');

    assert.equal(labelText(root, 'OrderLabel'), '当前订单：尺子 0/1');
    assert.equal(labelText(root, 'StatusLabel'), '订单完成：铅笔、橡皮、尺子');
    assert.deepEqual(statusColor(root), { r: 60, g: 140, b: 80, a: 255 });
    assert.equal(labelText(root, 'BasketTitleLabel'), '暂存篮：0/2');
    assert.deepEqual(slotTexts(root), ['空', '空']);
    assert.deepEqual(boardItemNames(root), ['r2']);

    clickItemNode(root, 'r2');
    assert.equal(labelText(root, 'OrderLabel'), '当前订单：无');
    assert.equal(labelText(root, 'StatusLabel'), '通关成功！');
});
