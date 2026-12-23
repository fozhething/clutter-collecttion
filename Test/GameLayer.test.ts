/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AudioClip, AudioSource, Button, Label, Node, Sprite, UIOpacity } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { StorageManager } from '../assets/scripts/core/StorageManager';
import { UserData } from '../assets/scripts/core/UserData';
import { Part1Item } from '../assets/scripts/game/Part1Item';
import { Part2Item } from '../assets/scripts/game/Part2Item';
import { Part3Item } from '../assets/scripts/game/Part3Item';
import { BoardView } from '../assets/scripts/game/BoardView';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import {
    bundleCalls,
    installDefaultBundleLoader,
    makeMouseWheelEvent,
    makeNodeTree,
    makeTouchEvent,
    resetMock,
    waitFor,
    type DefaultLoaderOptions,
} from './helpers';

let originalLog: typeof console.log;
let originalError: typeof console.error;
let logs: string[];
let errors: string[];
let layerNodes: Node[] = [];
let activeStub: ReturnType<typeof stubLayer> | null = null;

function resetAudio(): any {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
    return am;
}

function stubLayer(): {
    opened: Array<{ id: UIID; params: any }>;
    closed: UIID[];
    toasts: string[];
    restore: () => void;
} {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const toasts: string[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    const originalToast = lm.toast.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    return {
        opened,
        closed,
        toasts,
        restore: () => {
            lm.open = originalOpen;
            lm.close = originalClose;
            lm.toast = originalToast;
        },
    };
}

function installLayerStub(): ReturnType<typeof stubLayer> {
    activeStub?.restore();
    activeStub = stubLayer();
    return activeStub;
}

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    // 默认关闭一次性引导/提示，个别用例再显式打开验证
    UserData.instance.data.guideCompleted = true;
    UserData.instance.data.level2TipShown = true;
    LayerManager.instance.reset();
    (GameLayer as any).current = null;
    resetAudio();
    layerNodes = [];
    logs = [];
    errors = [];
    originalLog = console.log;
    originalError = console.error;
    console.log = (...args: any[]) => {
        logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
    };
    console.error = (...args: any[]) => {
        errors.push(args.join(' '));
    };
});

afterEach(() => {
    activeStub?.restore();
    activeStub = null;
    for (const node of layerNodes) {
        if (node.isValid) node.destroy();
        for (const comp of [...node.components]) {
            EventManager.instance.targetOff(comp);
        }
    }
    (GameLayer as any).current = null;
    console.log = originalLog;
    console.error = originalError;
});

function createGameLayerTree(): Node {
    return makeNodeTree('GameLayer', {
        size: { width: 720, height: 1560 },
        children: {
            ndGuide1: {},
            ndGuide2: {},
            ndHint2: {},
            ndHint3: {},
            ndNoAdHint: {},
            ndDifficulty: {},
            ndTitleImg: {},
            ndPart3: {
                size: { width: 720, height: 1560 },
                children: {
                    imgBg: { sprite: true, size: { width: 1220, height: 1560 } },
                },
            },
            ndActionTop: {},
            ndAdapterUI: {
                children: {
                    levelName: { label: '' },
                    btnSet: { button: true },
                    btnFeedback: {},
                    ndPlayHint1: {},
                    ndPlayHint2: {},
                    ndPart1: { children: { oldSlot: {} } },
                    ndPart2: { children: { BG: {}, oldSlot: {} } },
                },
            },
        },
    });
}

async function bootGameLayer(
    level = 1,
    options: DefaultLoaderOptions = {}
): Promise<{ root: Node; layer: GameLayer; stub: ReturnType<typeof stubLayer> }> {
    const stub = installLayerStub();
    installDefaultBundleLoader({ prefabForMissing: true, ...options });
    const root = createGameLayerTree();
    layerNodes.push(root);
    const layer = root.addComponent(GameLayer) as GameLayer;
    layer.uiId = UIID.GameLayer;
    await layer.onAdded({ level });
    return { root, layer, stub };
}

function makeSmallLevel(overrides: Record<string, any> = {}): any {
    const { keepPositions, ...rest } = overrides;
    const level: any = {
        bgPosX: 0,
        bg: '2',
        levelName: '测试小关',
        order: [{ type: 1, count: 1 }],
        content: [{ id: '1-1', x: 0, y: 0 }],
        ...rest,
    };
    if (!keepPositions && Array.isArray(level.content)) {
        // 分开摆放，避免默认 200x150 模拟物品相互遮挡
        level.content = level.content.map((item: any, index: number) => ({
            ...item,
            x: -240 + (index % 3) * 240,
            y: 500 - Math.floor(index / 3) * 200,
        }));
    }
    return level;
}

function orderSlots(layer: GameLayer): Part1Item[] {
    return (layer as any)._orderSlots;
}

function basketSlots(layer: GameLayer): Part2Item[] {
    return (layer as any)._basketSlots;
}

function modelOf(layer: GameLayer): any {
    return (layer as any)._model;
}

function boardViewOf(layer: GameLayer): BoardView {
    return (layer as any)._boardView;
}

function itemsRoot(root: Node): Node {
    const items = root.getChildByPath('ndPart3/imgBg/items');
    assert.ok(items, '找不到 items 容器');
    return items!;
}

function boardItemNames(root: Node): string[] {
    return itemsRoot(root).children.map((child) => child.name);
}

function findBoardItemNode(root: Node, instanceId: string): Node {
    const node = itemsRoot(root).getChildByName(instanceId);
    assert.ok(node, `棋盘上找不到物品节点 ${instanceId}`);
    return node!;
}

function clickBoardAt(root: Node, x: number, y: number): void {
    const boardNode = root.getChildByName('ndPart3')!;
    boardNode.emit(Node.EventType.TOUCH_START, makeTouchEvent({ x, y }));
    boardNode.emit(Node.EventType.TOUCH_END, makeTouchEvent({ x, y }));
}

function clickItemNode(root: Node, instanceId: string): Node {
    const node = findBoardItemNode(root, instanceId);
    const pos = node.getWorldPosition();
    clickBoardAt(root, pos.x, pos.y);
    return node;
}

function dragBoard(root: Node, dx: number, dy: number): void {
    const boardNode = root.getChildByName('ndPart3')!;
    boardNode.emit(Node.EventType.TOUCH_START, makeTouchEvent({ x: 0, y: 0 }));
    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent({ x: dx, y: dy }, { x: dx, y: dy })
    );
    boardNode.emit(Node.EventType.TOUCH_END, makeTouchEvent({ x: dx, y: dy }, { x: dx, y: dy }));
}

function clickOrderAd(layer: GameLayer, slotIndex: number): void {
    const slot = orderSlots(layer)[slotIndex];
    assert.ok(slot, `找不到订单槽 ${slotIndex}`);
    const ndAd = slot.node.getChildByName('ndAd');
    assert.ok(ndAd, `订单槽 ${slotIndex} 缺少 ndAd`);
    ndAd!.emit(Node.EventType.TOUCH_END);
}

function clickOrderMagnet(layer: GameLayer, slotIndex: number): void {
    const slot = orderSlots(layer)[slotIndex];
    assert.ok(slot, `找不到订单槽 ${slotIndex}`);
    const btnFull = slot.node.getChildByPath('ndInfo/btnFull');
    assert.ok(btnFull, `订单槽 ${slotIndex} 缺少 btnFull`);
    btnFull!.emit(Node.EventType.TOUCH_END);
}

function clickBasketAd(layer: GameLayer, slotIndex: number): void {
    const slot = basketSlots(layer)[slotIndex];
    assert.ok(slot, `找不到暂存槽 ${slotIndex}`);
    const ndAd = slot.node.getChildByName('ndAd');
    assert.ok(ndAd, `暂存槽 ${slotIndex} 缺少 ndAd`);
    ndAd!.emit(Node.EventType.TOUCH_END);
}

// ===================== 启动与节点绑定 =====================

test('onAdded 进入真实第 1 关：原版布局节点、3 订单槽、7 暂存槽、标题、25 个物品与隐藏节点', async () => {
    const { root, layer, stub } = await bootGameLayer(1);
    assert.equal(GameLayer.current, layer);

    assert.ok(
        bundleCalls().some((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/item/Part1Item')
    );
    assert.ok(
        bundleCalls().some((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/item/Part2Item')
    );

    const hidden = [
        'ndGuide1',
        'ndGuide2',
        'ndHint2',
        'ndHint3',
        'ndNoAdHint',
        'ndDifficulty',
        'ndTitleImg',
        'ndAdapterUI/ndPlayHint1',
        'ndAdapterUI/ndPlayHint2',
        'ndAdapterUI/btnFeedback',
    ];
    for (const path of hidden) {
        assert.equal(root.getChildByPath(path)!.active, false, `${path} 应隐藏`);
    }

    const title = root.getChildByPath('ndAdapterUI/levelName')!.getComponent(Label)!;
    assert.equal(title.string, '第1关 我的书房');

    const ndPart1 = root.getChildByPath('ndAdapterUI/ndPart1')!;
    assert.equal(ndPart1.children.length, 3);
    assert.equal(ndPart1.getChildByName('oldSlot'), null);
    const orders = orderSlots(layer);
    assert.equal(orders.length, 3);
    assert.deepEqual(
        orders.map((slot) => slot.node.position.x),
        [-210, 0, 210]
    );
    assert.equal(orders[0].orderState?.type, '422');
    assert.equal(orders[0].orderState?.targetCount, 5);
    assert.equal(orders[0].node.active, true);
    assert.equal(orders[0].node.getChildByName('ndInfo')!.active, true);
    assert.equal(orders[0].node.getChildByName('ndAd')!.active, false);
    assert.equal(orders[1].orderState?.type, '376');
    assert.equal(orders[2].orderState, null);
    assert.equal(orders[2].node.active, true);
    assert.equal(orders[2].node.getChildByName('ndInfo')!.active, false);
    assert.equal(orders[2].node.getChildByName('ndAd')!.active, true);

    const ndPart2 = root.getChildByPath('ndAdapterUI/ndPart2')!;
    assert.equal(ndPart2.getChildByName('oldSlot'), null);
    assert.ok(ndPart2.getChildByName('BG'));
    assert.equal(ndPart2.children.length, 8);
    const baskets = basketSlots(layer);
    assert.equal(baskets.length, 7);
    assert.deepEqual(
        baskets.map((slot) => slot.node.position.x),
        [-270, -180, -90, 0, 90, 180, 270]
    );
    for (let i = 0; i < 7; i++) {
        const slot = baskets[i];
        const locked = i >= 5;
        assert.equal(slot.node.active, true);
        assert.equal(slot.node.getChildByName('ndInfo')!.active, !locked, `暂存槽 ${i} ndInfo`);
        assert.equal(slot.node.getChildByName('ndAd')!.active, locked, `暂存槽 ${i} ndAd`);
        assert.equal(slot.itemData, null);
    }

    const boardView = boardViewOf(layer);
    assert.ok(boardView);
    assert.equal(boardView.contentRoot, root.getChildByPath('ndPart3/imgBg'));
    assert.equal(boardView.bgSprite, root.getChildByPath('ndPart3/imgBg')!.getComponent(Sprite));
    assert.equal(boardView.itemsContainer, itemsRoot(root));
    assert.equal(itemsRoot(root).children.length, 25);
    assert.ok(itemsRoot(root).children.every((node) => node.getComponent(Part3Item)));

    const opacity = root.getComponent(UIOpacity)!;
    assert.equal(opacity.opacity, 255);
    assert.equal(stub.opened.some((call) => call.id === UIID.Guide), false);
    assert.ok(logs.some((line) => line.includes('[Analytics:Mock] level_start') && line.includes('"level":1')));
});

// ===================== 物品点击与飞行动画 =====================

test('点击匹配订单物品：模型计数+1、物品飞向订单槽并销毁、订单计数刷新', async () => {
    const level = makeSmallLevel({
        order: [
            { type: 1, count: 2 },
            { type: 2, count: 1 },
        ],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '1-2', x: 10, y: 10 },
            { id: '3-1', x: 20, y: 20 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const slot0 = orderSlots(layer)[0];
    const flyLayer = root.getChildByName('ndActionTop')!;
    const node = findBoardItemNode(root, '1-1#0');

    clickItemNode(root, '1-1#0');

    assert.equal(model.activeOrders[0].collectedCount, 1);
    assert.equal(model.activeOrders[0].completed, false);
    assert.equal(model.boardItems.length, 2);
    assert.equal(model.remainingSceneItems, 2);
    assert.equal(itemsRoot(root).children.includes(node), false);
    assert.equal(node.isValid, false);
    assert.equal(flyLayer.children.length, 0);
    assert.equal(slot0.orderState?.collectedCount, 1);
    const ndLab = slot0.node.getChildByPath('ndInfo/ndTask/ndLab')!;
    assert.equal(ndLab.getChildByName('lab_1')!.getComponent(Label)!.string, '1');
    assert.equal(ndLab.getChildByName('lab_3')!.getComponent(Label)!.string, '2');
    assert.equal(stub.opened.filter((call) => call.id === UIID.WinPopup).length, 0);

    // 第二件补齐订单：完成动画后槽 0 补位（订单已用尽 → 隐藏）
    clickItemNode(root, '1-2#1');
    await waitFor(
        () => model.activeOrders[0] === null && slot0.orderState === null && slot0.node.active === false,
        '订单完成后未补位/隐藏槽位'
    );
    assert.equal(stub.opened.filter((call) => call.id === UIID.WinPopup).length, 0);
});

test('订单连续完成链：篮子物品自动抵扣新订单、连续补位，并在全部完成后结算胜利', async () => {
    const level = makeSmallLevel({
        bg: '3',
        levelName: '链式通关',
        order: [
            { type: 1, count: 1 },
            { type: 2, count: 1 },
            { type: 3, count: 1 },
            { type: 4, count: 1 },
        ],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '2-1', x: 0, y: 0 },
            { id: '3-1', x: 0, y: 0 },
            { id: '4-1', x: 0, y: 0 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const orders = orderSlots(layer);
    const baskets = basketSlots(layer);
    const winEvents: any[] = [];
    const onWin = (...args: any[]) => winEvents.push(args);
    EventManager.instance.on(GameEvent.LEVEL_WIN, onWin);

    try {
        // 类型 3 未激活 → 进入暂存篮
        clickItemNode(root, '3-1#2');
        await waitFor(() => model.basketItems.length === 1 && baskets[0].itemData?.instanceId === '3-1#2', '暂存篮未刷新');
        assert.equal(baskets[0].node.getChildByName('ndInfo')!.active, true);

        // 完成订单 1 → 槽 0 补位订单 3 → 自动抵扣篮子里的类型 3 → 连续完成 → 再补位订单 4
        clickItemNode(root, '1-1#0');
        await waitFor(
            () =>
                model.activeOrders[0]?.type === '4' &&
                model.basketItems.length === 0 &&
                orders[0].orderState?.type === '4' &&
                baskets[0].itemData === null,
            '连续完成与自动抵扣链未正确结束'
        );
        assert.equal(orders[0].node.active, true);
        assert.equal(stub.opened.filter((call) => call.id === UIID.WinPopup).length, 0);

        // 完成订单 2 → 槽 1 隐藏
        clickItemNode(root, '2-1#1');
        await waitFor(() => model.activeOrders[1] === null && orders[1].node.active === false, '槽 1 未隐藏');
        assert.equal(stub.opened.filter((call) => call.id === UIID.WinPopup).length, 0);

        // 时间推进后完成最后一张订单 4 → 胜利结算
        (layer as any).update(12);
        clickItemNode(root, '4-1#3');
        await waitFor(
            () => stub.opened.some((call) => call.id === UIID.WinPopup) && model.isSettled,
            '全部订单完成后未结算胜利'
        );
        const winCall = stub.opened.find((call) => call.id === UIID.WinPopup)!;
        assert.deepEqual(winCall.params, { level: 90, stars: 3, elapsed: 12, bg: '3' });
        assert.equal(model.status, 'win');
        assert.equal(UserData.instance.data.currentLevel, 91);
        assert.equal(UserData.instance.data.maxUnlockedLevel, 91);
        assert.equal(UserData.instance.data.levelStars[90], 3);
        assert.equal(UserData.instance.data.levelBestTimes[90], 12);
        assert.deepEqual(winEvents, [[90, 3, 12]]);
        assert.ok(logs.some((line) => line.includes('[Analytics:Mock] level_finish') && line.includes('"win":true')));
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_WIN, onWin);
    }
});

test('非匹配物品进暂存篮：飞向对应槽并刷新；第 4 件弹 FillBasketTipPopup 且只弹一次；第 5 件放满立即失败', async () => {
    const level = makeSmallLevel({
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '9-1', x: 0, y: 0 },
            { id: '9-2', x: 0, y: 0 },
            { id: '9-3', x: 0, y: 0 },
            { id: '9-4', x: 0, y: 0 },
            { id: '9-5', x: 0, y: 0 },
        ],
    });
    const failEvents: any[] = [];
    const onFail = (...args: any[]) => failEvents.push(args);
    EventManager.instance.on(GameEvent.LEVEL_FAIL, onFail);
    try {
        const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
        const model = modelOf(layer);
        const baskets = basketSlots(layer);
        let popInCalls = 0;
        const originalPopIn = baskets[0].playPopIn.bind(baskets[0]);
        baskets[0].playPopIn = () => {
            popInCalls++;
            originalPopIn();
        };

        clickItemNode(root, '9-1#0');
        assert.equal(model.basketItems.length, 1);
        assert.equal(model.basketItems[0].instanceId, '9-1#0');
        await waitFor(
            () => baskets[0].itemData?.instanceId === '9-1#0' && popInCalls === 1,
            '第 1 件未刷新到暂存槽或未播放弹入动画'
        );
        assert.equal(popInCalls, 1);
        assert.equal(stub.opened.filter((call) => call.id === UIID.FillBasketTipPopup).length, 0);

        clickItemNode(root, '9-2#1');
        clickItemNode(root, '9-3#2');
        await waitFor(() => baskets[2].itemData?.instanceId === '9-3#2', '前 3 件未刷新到暂存槽');
        assert.equal(stub.opened.filter((call) => call.id === UIID.FillBasketTipPopup).length, 0);

        // 第 4 件（unlocked-1）触发一次提示
        clickItemNode(root, '9-4#3');
        await waitFor(
            () => stub.opened.filter((call) => call.id === UIID.FillBasketTipPopup).length === 1,
            '第 4 件未弹出篮满提示'
        );

        // 第 5 件放满最后一个槽 → 立即失败并弹 FailPopup
        stub.closed.length = 0;
        clickItemNode(root, '9-5#4');
        await waitFor(
            () => stub.opened.some((call) => call.id === UIID.FailPopup) && model.status === 'fail',
            '放满暂存篮未立即失败'
        );
        const failCall = stub.opened.find((call) => call.id === UIID.FailPopup)!;
        assert.deepEqual(failCall.params, { level: 90 });
        assert.equal(model.isSettled, true);
        assert.equal(model.basketItems.length, 5);
        assert.deepEqual(failEvents, [['basket_full']]);
        assert.equal(stub.opened.filter((call) => call.id === UIID.FillBasketTipPopup).length, 1);
        // 失败弹窗出现前关闭篮满提示，避免两个弹窗重叠
        assert.ok(stub.closed.includes(UIID.FillBasketTipPopup));
        assert.ok(logs.some((line) => line.includes('[Analytics:Mock] level_finish') && line.includes('"win":false')));
        await waitFor(() => baskets[4].itemData?.instanceId === '9-5#4', '第 5 件未刷新到暂存槽');
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_FAIL, onFail);
    }
});

// ===================== 复活、清篮、设置暂停 =====================

test('reviveFromFail：清空暂存篮、退回物品重建到棋盘并可再次点击，恢复 playing', async () => {
    const level = makeSmallLevel({
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '9-1', x: 0, y: 0 },
            { id: '9-2', x: 10, y: 0 },
            { id: '9-3', x: 20, y: 0 },
            { id: '9-4', x: 30, y: 0 },
            { id: '9-5', x: 40, y: 0 },
            { id: '9-6', x: 50, y: 0 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const reviveEvents: any[] = [];
    const onRevive = (...args: any[]) => reviveEvents.push(args);
    EventManager.instance.on(GameEvent.LEVEL_REVIVE, onRevive);
    try {
        for (let i = 0; i < 5; i++) {
            clickItemNode(root, `9-${i + 1}#${i}`);
        }
        await waitFor(
            () =>
                model.status === 'fail' &&
                model.isSettled &&
                basketSlots(layer).filter((slot) => slot.itemData !== null).length === 5,
            '未进入失败状态或暂存槽未刷新完成'
        );
        assert.equal(model.basketItems.length, 5);
        assert.equal(boardViewOf(layer).getActiveItems().length, 1);

        assert.equal(layer.reviveFromFail(), true);
        assert.equal(model.status, 'playing');
        assert.equal(model.isSettled, false);
        assert.equal(model.reviveCount, 1);
        assert.equal(model.basketItems.length, 0);
        assert.equal(model.boardItems.length, 6);
        assert.equal(model.remainingSceneItems, 6);
        assert.equal(reviveEvents.length, 1);
        assert.equal(reviveEvents[0][0].length, 5);

        await waitFor(
            () => boardViewOf(layer).getActiveItems().length === 6 && basketsEmpty(layer),
            '回退物品未重建或暂存篮未刷新'
        );
        // 退回物品可再次点击进入暂存篮（选择最后追加的最上层物品，避免随机落点重叠遮挡）
        clickItemNode(root, '9-5#4');
        assert.equal(model.basketItems.length, 1);
        assert.equal(model.basketItems[0].instanceId, '9-5#4');
        await waitFor(() => basketSlots(layer)[0].itemData?.instanceId === '9-5#4', '退回物品再次点击未进入暂存槽');
        assert.equal(stub.opened.filter((call) => call.id === UIID.FailPopup).length, 1);
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_REVIVE, onRevive);
    }
});

function basketsEmpty(layer: GameLayer): boolean {
    return basketSlots(layer).every((slot) => slot.itemData === null);
}

test('clearBasketToBoard：playing 时退回全部物品并刷新视图，空篮返回 false', async () => {
    const level = makeSmallLevel({
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '9-1', x: 0, y: 0 },
            { id: '9-2', x: 10, y: 0 },
        ],
    });
    const { root, layer } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    assert.equal(layer.clearBasketToBoard(), false);

    clickItemNode(root, '9-1#0');
    clickItemNode(root, '9-2#1');
    await waitFor(
        () =>
            model.basketItems.length === 2 &&
            basketSlots(layer)[0].itemData?.instanceId === '9-1#0' &&
            basketSlots(layer)[1].itemData?.instanceId === '9-2#1',
        '物品未进入暂存篮或暂存槽未刷新'
    );
    assert.equal(layer.clearBasketToBoard(), true);
    assert.equal(model.status, 'playing');
    assert.equal(model.isSettled, false);
    assert.equal(model.basketItems.length, 0);
    await waitFor(
        () => boardViewOf(layer).getActiveItems().length === 2 && basketsEmpty(layer),
        '清篮后物品未回到棋盘/暂存篮未刷新'
    );
});

test('btnSet：点击后暂停计时并打开 SetPopup {inGame:true}，暂停期间拖拽/滚轮/点击均无效，恢复后正常', async () => {
    const level = makeSmallLevel({
        order: [{ type: 1, count: 1 }],
        content: [{ id: '1-1', x: 0, y: 0 }],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const btnSet = root.getChildByPath('ndAdapterUI/btnSet')!;
    btnSet.emit(Button.EventType.CLICK);
    assert.equal(model.isPaused, true);
    const setCall = stub.opened.find((call) => call.id === UIID.SetPopup);
    assert.ok(setCall);
    assert.deepEqual(setCall!.params, { inGame: true });

    const node = findBoardItemNode(root, '1-1#0');
    const contentRoot = root.getChildByPath('ndPart3/imgBg')!;
    const boardNode = root.getChildByName('ndPart3')!;
    clickItemNode(root, '1-1#0');
    dragBoard(root, 50, 0);
    boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(1));
    assert.equal(model.boardItems.length, 1);
    assert.equal(model.activeOrders[0].collectedCount, 0);
    assert.equal(node.isValid, true);
    assert.equal(itemsRoot(root).children.includes(node), true);
    assert.equal(boardViewOf(layer).getActiveItems().length, 1);
    assert.equal(contentRoot.position.x, 0);
    assert.equal(contentRoot.scale.x, 1);

    // 继续游戏后恢复交互
    layer.setPaused(false);
    dragBoard(root, 50, 0);
    assert.equal(contentRoot.position.x, 50);
});

test('遮挡与交互守卫集成：被遮挡物品点击不触发模型计数，移走上层后恢复可点', async () => {
    const level = makeSmallLevel({
        keepPositions: true,
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '9-1', x: 80, y: 0 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const lowerComp = itemsRoot(root).getChildByName('1-1#0')!.getComponent(Part3Item)!;
    const upperComp = itemsRoot(root).getChildByName('9-1#1')!.getComponent(Part3Item)!;
    assert.equal(lowerComp.isBlocked, true);
    assert.equal(upperComp.isBlocked, false);

    let shakeCalls = 0;
    const originalShake = lowerComp.playBlockedShake.bind(lowerComp);
    lowerComp.playBlockedShake = () => {
        shakeCalls++;
        originalShake();
    };

    // 点击只落在下层被遮挡物品上
    clickBoardAt(root, -50, 0);
    assert.equal(shakeCalls, 1);
    assert.equal(model.boardItems.length, 2);
    assert.equal(model.activeOrders[0].collectedCount, 0);
    assert.equal(model.basketItems.length, 0);

    // 点击上层物品右侧（不落在下层）进入暂存篮
    clickBoardAt(root, 120, 0);
    await waitFor(
        () => model.basketItems.length === 1 && model.basketItems[0].instanceId === '9-1#1',
        '上层物品未进入暂存篮'
    );
    assert.equal(lowerComp.isBlocked, false);
    assert.equal(lowerComp.itemSprite?.color?.r, 255);

    // 上层移走后下层可正常收集并完成最后订单
    clickBoardAt(root, 0, 0);
    assert.equal(model.boardItems.length, 0);
    await waitFor(() => stub.opened.some((call) => call.id === UIID.WinPopup), '收集下层物品后未完成订单');
});

// ===================== 解锁广告与订单磁铁 =====================

test('解锁订单槽：点击第 3 槽广告 → 解锁并填充下一条订单，自动抵扣篮子中匹配物品', async () => {
    const level = makeSmallLevel({
        order: [
            { type: 1, count: 1 },
            { type: 2, count: 1 },
            { type: 3, count: 2 },
            { type: 4, count: 1 },
        ],
        content: [
            { id: '3-1', x: 0, y: 0 },
            { id: '4-1', x: 10, y: 0 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const orders = orderSlots(layer);

    clickItemNode(root, '3-1#0');
    await waitFor(() => model.basketItems.length === 1 && basketSlots(layer)[0].itemData?.instanceId === '3-1#0', '类型 3 未进入暂存篮');

    clickOrderAd(layer, 2);
    await waitFor(
        () => model.unlockedOrderSlots === 3 && orders[2].orderState?.type === '3' && orders[2].orderState?.collectedCount === 1,
        '订单槽 3 未解锁并自动抵扣'
    );
    assert.equal(orders[2].node.getChildByName('ndInfo')!.active, true);
    assert.equal(orders[2].node.getChildByName('ndAd')!.active, false);
    assert.equal(model.basketItems.length, 0);
    await waitFor(() => basketsEmpty(layer), '抵扣后暂存篮未刷新');
    assert.ok(
        logs.some((line) => line.includes('[Analytics:Mock] ad_reward') && line.includes('"scene":"unlock_order_slot"'))
    );
    assert.equal(stub.opened.filter((call) => call.id === UIID.FailPopup).length, 0);
});

test('解锁暂存篮槽：点击锁定槽广告依次解锁第 6、7 槽并刷新锁定态', async () => {
    const level = makeSmallLevel();
    const { layer } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const baskets = basketSlots(layer);

    assert.equal(baskets[5].node.getChildByName('ndAd')!.active, true);
    clickBasketAd(layer, 5);
    await waitFor(() => model.unlockedBasketSlots === 6 && baskets[5].node.getChildByName('ndAd')!.active === false, '第 6 槽未解锁');
    assert.equal(baskets[5].node.getChildByName('ndInfo')!.active, true);

    clickBasketAd(layer, 6);
    await waitFor(() => model.unlockedBasketSlots === 7 && baskets[6].node.getChildByName('ndAd')!.active === false, '第 7 槽未解锁');
    assert.ok(
        logs.some((line) => line.includes('[Analytics:Mock] ad_reward') && line.includes('"scene":"unlock_basket_slot"'))
    );
});

test('订单磁铁：点击 btnFull 看广告后填满订单并移除场景中同类型物品；广告失败 toast 提示', async () => {
    const level = makeSmallLevel({
        order: [
            { type: 1, count: 2 },
            { type: 2, count: 1 },
        ],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '1-2', x: 10, y: 0 },
            { id: '1-3', x: 20, y: 0 },
            { id: '9-1', x: 30, y: 0 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const orders = orderSlots(layer);
    const boardView = boardViewOf(layer);

    clickOrderMagnet(layer, 0);
    await waitFor(
        () =>
            model.activeOrders[0] === null &&
            orders[0].orderState === null &&
            boardView.getActiveItems().length === 2,
        '订单磁铁未填满订单并移除场景物品'
    );
    assert.equal(model.remainingSceneItems, 2);
    const remainingNames = boardView.getActiveItems().map((item) => item.itemData?.instanceId);
    assert.equal(remainingNames.includes('1-3#2'), true);
    assert.equal(remainingNames.includes('9-1#3'), true);
    assert.equal(remainingNames.includes('1-1#0'), false);
    assert.equal(remainingNames.includes('1-2#1'), false);
    assert.equal(itemsRoot(root).getChildByName('1-1#0'), null);
    assert.ok(
        logs.some((line) => line.includes('[Analytics:Mock] ad_reward') && line.includes('"scene":"order_fill_full"'))
    );

    // 广告失败：toast 提示且不改订单
    const originalShowAd = PlatformManager.instance.showRewardedVideoAd.bind(PlatformManager.instance);
    PlatformManager.instance.showRewardedVideoAd = (async () => false) as any;
    try {
        clickOrderMagnet(layer, 1);
        await waitFor(() => stub.toasts.includes('广告未完整观看'), '磁铁广告失败未 toast');
        assert.equal(model.activeOrders[1]?.completed, false);
    } finally {
        PlatformManager.instance.showRewardedVideoAd = originalShowAd;
    }
});

// ===================== 引导、提示、埋点与加载失败 =====================

test('首次进入第 1 关弹 Guide；已完成引导不弹；第 2 关首次弹 Level2Tip 并保存标记，再次进入不重复', async () => {
    UserData.instance.data.guideCompleted = false;
    UserData.instance.data.level2TipShown = true;
    installDefaultBundleLoader({
        prefabForMissing: true,
        customLevels: { 1: makeSmallLevel({ levelName: '引导关' }) },
    });
    const stub = installLayerStub();
    const root = createGameLayerTree();
    layerNodes.push(root);
    const layer = root.addComponent(GameLayer) as GameLayer;
    await layer.onAdded({ level: 1 });
    assert.equal(stub.opened.filter((call) => call.id === UIID.Guide).length, 1);
    layer.onRemoved();

    // 已完成引导
    UserData.instance.data.guideCompleted = true;
    const stub2 = installLayerStub();
    const root2 = createGameLayerTree();
    layerNodes.push(root2);
    const layer2 = root2.addComponent(GameLayer) as GameLayer;
    await layer2.onAdded({ level: 1 });
    assert.equal(stub2.opened.some((call) => call.id === UIID.Guide), false);
    layer2.onRemoved();

    // 第 2 关首次提示
    UserData.instance.data.guideCompleted = true;
    UserData.instance.data.level2TipShown = false;
    const stub3 = installLayerStub();
    const root3 = createGameLayerTree();
    layerNodes.push(root3);
    const layer3 = root3.addComponent(GameLayer) as GameLayer;
    await layer3.onAdded({ level: 2 });
    assert.equal(stub3.opened.filter((call) => call.id === UIID.Level2TipPopup).length, 1);
    assert.equal(UserData.instance.data.level2TipShown, true);
    assert.equal(StorageManager.getItem<any>('user_save_v1', {}).level2TipShown, true);

    await layer3.enterLevel(2);
    assert.equal(stub3.opened.filter((call) => call.id === UIID.Level2TipPopup).length, 1);
    layer3.onRemoved();
});

test('加载不存在的关卡：toast 提示、输出错误、不输出 level_start 且保留当前画面', async () => {
    const level = makeSmallLevel({ levelName: '当前关' });
    const { root, layer, stub } = await bootGameLayer(90, {
        customLevels: { 90: level },
        omitLevelFiles: [99],
    });
    const model = modelOf(layer);
    assert.equal(model.levelId, 90);
    const itemCount = boardItemNames(root).length;
    const startLogsBefore = logs.filter((line) => line.includes('[Analytics:Mock] level_start')).length;

    await layer.enterLevel(99);

    assert.ok(stub.toasts.includes('第 99 关加载失败'));
    assert.ok(errors.some((line) => line.includes('levelId=99')));
    assert.equal(logs.filter((line) => line.includes('[Analytics:Mock] level_start')).length, startLogsBefore);
    assert.equal(model.levelId, 90);
    assert.equal(root.getChildByPath('ndAdapterUI/levelName')!.getComponent(Label)!.string, '第90关 当前关');
    assert.equal(boardItemNames(root).length, itemCount);
});

// ===================== 重开、GM、并发 =====================

test('LEVEL_RESTART 事件：重新进入当前关，重置模型/槽位/棋盘与篮满提示标记', async () => {
    const level = makeSmallLevel({
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '9-1', x: 0, y: 0 },
            { id: '9-2', x: 10, y: 0 },
            { id: '9-3', x: 20, y: 0 },
            { id: '9-4', x: 30, y: 0 },
            { id: '9-5', x: 40, y: 0 },
        ],
    });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    for (let i = 0; i < 4; i++) {
        clickItemNode(root, `9-${i + 1}#${i}`);
    }
    await waitFor(
        () => model.basketItems.length === 4 && stub.opened.some((call) => call.id === UIID.FillBasketTipPopup),
        '第 4 件未触发提示'
    );
    assert.equal((layer as any)._fillBasketTipShown, true);

    EventManager.instance.emit(GameEvent.LEVEL_RESTART);
    await waitFor(
        () =>
            model.levelId === 90 &&
            model.basketItems.length === 0 &&
            model.remainingSceneItems === 5 &&
            boardItemNames(root).length === 5 &&
            (layer as any)._fillBasketTipShown === false,
        'LEVEL_RESTART 未重置关卡'
    );
    assert.equal(root.getChildByPath('ndAdapterUI/levelName')!.getComponent(Label)!.string, '第90关 测试小关');
    await waitFor(() => basketsEmpty(layer), '重开后暂存篮未刷新');
});

test('debugInstantWin：进行中直接通关结算并打开 WinPopup；重复调用/暂停状态返回 false', async () => {
    const level = makeSmallLevel({ bg: '2', levelName: 'GM通关' });
    const { root, layer, stub } = await bootGameLayer(90, { customLevels: { 90: level } });
    const model = modelOf(layer);
    const winEvents: any[] = [];
    const onWin = (...args: any[]) => winEvents.push(args);
    EventManager.instance.on(GameEvent.LEVEL_WIN, onWin);
    try {
        (layer as any).update(5);
        assert.equal(layer.debugInstantWin(), true);
        assert.equal(model.status, 'win');
        assert.equal(model.isSettled, true);
        assert.equal(UserData.instance.data.currentLevel, 91);
        assert.equal(UserData.instance.data.maxUnlockedLevel, 91);
        assert.equal(UserData.instance.data.levelStars[90], 3);
        assert.equal(UserData.instance.data.levelBestTimes[90], 5);
        assert.deepEqual(winEvents, [[90, 3, 5]]);
        const winCalls = stub.opened.filter((call) => call.id === UIID.WinPopup);
        assert.equal(winCalls.length, 1);
        assert.deepEqual(winCalls[0].params, { level: 90, stars: 3, elapsed: 5, bg: '2' });

        assert.equal(layer.debugInstantWin(), false);
        assert.equal(winEvents.length, 1);
        assert.equal(stub.opened.filter((call) => call.id === UIID.WinPopup).length, 1);
        assert.equal(root.getChildByPath('ndAdapterUI/levelName')!.getComponent(Label)!.string, '第90关 GM通关');
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_WIN, onWin);
    }

    const second = await bootGameLayer(90, { customLevels: { 90: level } });
    second.layer.setPaused(true);
    assert.equal(second.layer.debugInstantWin(), false);
    assert.equal(modelOf(second.layer).status, 'playing');
    assert.equal(modelOf(second.layer).isSettled, false);
    assert.equal(second.stub.opened.filter((call) => call.id === UIID.WinPopup).length, 0);
});

test('音频与埋点：匹配订单播放 itemeffect 或 clickRight1，暂存播放 itemFallBox', async () => {
    const level = makeSmallLevel({
        order: [{ type: 1, count: 1 }],
        content: [
            { id: '1-1', x: 0, y: 0 },
            { id: '9-1', x: 10, y: 0 },
        ],
    });
    const { root, layer } = await bootGameLayer(90, { customLevels: { 90: level } });
    AudioManager.instance.init(root);
    const effectSource = () => (AudioManager.instance as any)._effectSource as any;
    const effId = ConfigLoader.getItemEffect('1-1');
    const expectedOrderSound = effId ? `sound/${effId}` : 'sound/clickRight1';

    clickItemNode(root, '9-1#1');
    await waitFor(
        () => effectSource().oneShotCalls.some((call: any) => call.clip.name === 'sound/itemFallBox'),
        '暂存音效未播放'
    );
    clickItemNode(root, '1-1#0');
    await waitFor(
        () => effectSource().oneShotCalls.some((call: any) => call.clip.name === expectedOrderSound),
        '交付音效未播放'
    );
    await waitFor(
        () => logs.some((line) => line.includes('[Analytics:Mock] level_finish')),
        '未输出通关埋点'
    );
    assert.ok(
        bundleCalls().some(
            (call) =>
                call.type === AudioClip &&
                call.path === expectedOrderSound
        )
    );
});

test('并发保护：连续 enterLevel 时较早的慢请求不会覆盖最新关卡', async () => {
    let slowLevel1 = false;
    const level1 = makeSmallLevel({ levelName: '慢关卡1', content: [{ id: '9-1', x: 0, y: 0 }] });
    const level2 = makeSmallLevel({
        levelName: '快关卡2',
        order: [{ type: 2, count: 1 }],
        content: [
            { id: '2-1', x: 0, y: 0 },
            { id: '2-2', x: 10, y: 0 },
        ],
    });
    const { root, layer } = await bootGameLayer(2, {
        customLevels: { 1: level1, 2: level2 },
        delay: (bundle: string, path: string) =>
            slowLevel1 && bundle === 'config' && path === 'json/level/level_1' ? 80 : 0,
    });
    assert.equal(root.getChildByPath('ndAdapterUI/levelName')!.getComponent(Label)!.string, '第2关 快关卡2');
    const callsBefore = bundleCalls().filter((call) => call.path === 'json/level/level_1').length;
    slowLevel1 = true;

    const slowPromise = layer.enterLevel(1);
    await waitFor(
        () => bundleCalls().filter((call) => call.path === 'json/level/level_1').length > callsBefore,
        '慢关卡请求未开始加载'
    );
    const fastPromise = layer.enterLevel(2);
    await Promise.all([slowPromise, fastPromise]);

    assert.equal(modelOf(layer).levelId, 2);
    assert.equal(root.getChildByPath('ndAdapterUI/levelName')!.getComponent(Label)!.string, '第2关 快关卡2');
    assert.deepEqual(boardItemNames(root), ['2-1#0', '2-2#1']);
});
