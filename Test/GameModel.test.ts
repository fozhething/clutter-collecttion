/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { ConfigLoader, LevelConfig } from '../assets/scripts/core/ConfigLoader';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { UserData } from '../assets/scripts/core/UserData';
import { GameModel } from '../assets/scripts/game/GameModel';
import { installDefaultBundleLoader, resetMock } from './helpers';

const TestTarget = {};

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    EventManager.instance.targetOff(TestTarget);
});

afterEach(() => {
    EventManager.instance.targetOff(TestTarget);
});

function makeContent(type: string, count: number, prefix = ''): any[] {
    return Array.from({ length: count }, (_v, i) => ({
        instanceId: `${prefix}${type}-${i}#${i}`,
        type,
        assetId: `${type}-${i + 1}`,
        x: i * 10,
        y: -i * 10,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
    }));
}

function makeLevel(overrides: Record<string, any> = {}): LevelConfig {
    return {
        levelId: 1,
        levelName: '测试关',
        theme: 1,
        bg: '1',
        bgPosX: 0,
        activeOrderSlots: 2,
        basketCapacity: 5,
        orders: [
            { type: '101', count: 2 },
            { type: '102', count: 1 },
            { type: '103', count: 1 },
        ],
        content: [
            { instanceId: '101-1#0', type: '101', assetId: '101-1', x: -120, y: 100, scaleX: 1, scaleY: 1, angle: 0 },
            { instanceId: '101-2#1', type: '101', assetId: '101-2', x: 100, y: 100, scaleX: 1, scaleY: 1, angle: 0 },
            { instanceId: '102-1#2', type: '102', assetId: '102-1', x: -120, y: -100, scaleX: 1, scaleY: 1, angle: 0 },
            { instanceId: '103-1#3', type: '103', assetId: '103-1', x: 100, y: -100, scaleX: 1, scaleY: 1, angle: 0 },
        ],
        ...overrides,
    };
}

// ===================== 初始化与槽位填充 =====================

test('initLevel：初始化槽位模型、默认解锁数量、棋盘物品、阈值与状态并派发 LEVEL_INIT_DONE', () => {
    const model = new GameModel();
    const initEvents: any[] = [];
    EventManager.instance.on(GameEvent.LEVEL_INIT_DONE, (...args: any[]) => initEvents.push(args), TestTarget);

    model.initLevel(makeLevel());

    assert.equal(model.levelId, 1);
    assert.equal(model.levelName, '测试关');
    assert.equal(model.levelConfig?.levelId, 1);
    assert.equal(model.status, 'playing');
    assert.equal(model.allOrders.length, 3);
    assert.deepEqual(model.allOrders[0], { type: '101', count: 2 });
    assert.equal(model.nextOrderIndex, 2);
    assert.equal(model.unlockedOrderSlots, 2);
    assert.equal(model.unlockedBasketSlots, 5);
    assert.equal(model.activeOrders.length, 3);
    assert.ok(model.activeOrders[0]);
    assert.ok(model.activeOrders[1]);
    assert.equal(model.activeOrders[2], null);
    assert.deepEqual(model.activeOrders[0], {
        type: '101',
        targetCount: 2,
        collectedCount: 0,
        completed: false,
    });
    assert.deepEqual(model.activeOrders[1], {
        type: '102',
        targetCount: 1,
        collectedCount: 0,
        completed: false,
    });
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.boardItems.length, 4);
    assert.equal(model.remainingSceneItems, 4);
    assert.equal(model.threeStarTime, 90);
    assert.equal(model.twoStarTime, 150);
    assert.equal(model.elapsedSeconds, 0);
    assert.equal(model.isPaused, false);
    assert.equal(model.isSettled, false);
    assert.equal(model.reviveCount, 0);
    assert.equal(initEvents.length, 1);
    assert.equal(initEvents[0][0], model);
});

test('initLevel 使用真实第 1 关：25 件物品、2 个初始订单槽、阈值 90/150', async () => {
    resetMock();
    installDefaultBundleLoader();
    const config = await ConfigLoader.loadLevel(1);
    const model = new GameModel();
    model.initLevel(config);

    assert.equal(model.boardItems.length, 25);
    assert.equal(model.remainingSceneItems, 25);
    assert.equal(model.allOrders.length, 5);
    assert.equal(model.nextOrderIndex, 2);
    assert.equal(model.activeOrders[0]?.type, '422');
    assert.equal(model.activeOrders[1]?.type, '376');
    assert.equal(model.activeOrders[2], null);
    assert.equal(model.threeStarTime, 90);
    assert.equal(model.twoStarTime, 150);
});

test('重复 initLevel 不残留上一关数据，且订单对象与配置解耦', () => {
    const config = makeLevel();
    const snapshot = JSON.parse(JSON.stringify(config));
    const model = new GameModel();
    model.initLevel(config);
    const firstQueue = model.activeOrders;
    model.activeOrders[0]!.collectedCount = 2;
    model.basketItems.push({ instanceId: 'x#0', type: 'x', assetId: 'x-1' });
    model.boardItems.pop();
    model.elapsedSeconds = 50;
    model.isPaused = true;
    model.isSettled = true;
    model.reviveCount = 3;
    model.unlockedOrderSlots = 3;
    model.unlockedBasketSlots = 7;

    model.initLevel(makeLevel({ levelId: 2, levelName: '第二关', orders: [{ type: '621', count: 4 }], content: makeContent('621', 2) }));

    assert.notEqual(model.activeOrders, firstQueue);
    assert.equal(model.levelId, 2);
    assert.equal(model.activeOrders[0]?.type, '621');
    assert.equal(model.activeOrders[1], null);
    assert.equal(model.activeOrders[2], null);
    assert.equal(model.nextOrderIndex, 1);
    assert.equal(model.unlockedOrderSlots, 2);
    assert.equal(model.unlockedBasketSlots, 5);
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.boardItems.length, 2);
    assert.equal(model.remainingSceneItems, 2);
    assert.equal(model.elapsedSeconds, 0);
    assert.equal(model.isPaused, false);
    assert.equal(model.isSettled, false);
    assert.equal(model.reviveCount, 0);
    assert.deepEqual(config, snapshot);
});

test('initLevel 传入空配置抛出明确错误', () => {
    const model = new GameModel();
    assert.throws(() => model.initLevel(null as any), /需要有效的关卡配置/);
    assert.throws(() => model.initLevel(undefined as any), /需要有效的关卡配置/);
});

test('tick：仅进行中、未暂停、未结算且 dt>0 时累加', () => {
    const model = new GameModel();
    model.initLevel(makeLevel());
    model.tick(1.5);
    model.tick(2);
    assert.equal(model.elapsedSeconds, 3.5);
    model.tick(0);
    model.tick(-5);
    assert.equal(model.elapsedSeconds, 3.5);
    model.isPaused = true;
    model.tick(10);
    assert.equal(model.elapsedSeconds, 3.5);
    model.isPaused = false;
    model.isSettled = true;
    model.tick(10);
    assert.equal(model.elapsedSeconds, 3.5);
    model.isSettled = false;
    model.status = 'fail';
    model.tick(10);
    assert.equal(model.elapsedSeconds, 3.5);
});

test('fillOrderSlot：按顺序填充指定槽位，订单用尽后置空并返回 null', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '1', count: 1 },
                { type: '2', count: 1 },
                { type: '3', count: 2 },
                { type: '4', count: 1 },
            ],
        })
    );
    assert.equal(model.nextOrderIndex, 2);

    const third = model.fillOrderSlot(2);
    assert.deepEqual(third, { type: '3', targetCount: 2, collectedCount: 0, completed: false });
    assert.equal(model.activeOrders[2], third);
    assert.equal(model.nextOrderIndex, 3);

    const fourth = model.fillOrderSlot(0);
    assert.deepEqual(fourth, { type: '4', targetCount: 1, collectedCount: 0, completed: false });
    assert.equal(model.activeOrders[0], fourth);
    assert.equal(model.nextOrderIndex, 4);

    assert.equal(model.fillOrderSlot(1), null);
    assert.equal(model.activeOrders[1], null);
    assert.equal(model.fillOrderSlot(2), null);
    assert.equal(model.activeOrders[2], null);
});

// ===================== handleSceneItemClick =====================

test('handleSceneItemClick 匹配激活订单：移除棋盘、计数/完成、派发事件且不自动补位', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '1', count: 2 },
                { type: '2', count: 1 },
            ],
            content: [
                { instanceId: 'a#0', type: '1', assetId: '1-1', x: 0, y: 0 },
                { instanceId: 'b#1', type: '1', assetId: '1-2', x: 0, y: 0 },
                { instanceId: 'c#2', type: '2', assetId: '2-1', x: 0, y: 0 },
            ],
        })
    );
    const collectedEvents: any[] = [];
    const completedEvents: any[] = [];
    EventManager.instance.on(GameEvent.ITEM_COLLECTED_TO_ORDER, (...a: any[]) => collectedEvents.push(a), TestTarget);
    EventManager.instance.on(GameEvent.ORDER_COMPLETED, (...a: any[]) => completedEvents.push(a), TestTarget);

    const first = model.handleSceneItemClick({ instanceId: 'a#0' });
    assert.deepEqual(first, { target: 'order', slotIndex: 0 });
    assert.equal(model.activeOrders[0]!.collectedCount, 1);
    assert.equal(model.activeOrders[0]!.completed, false);
    assert.equal(model.boardItems.length, 2);
    assert.equal(model.remainingSceneItems, 2);
    assert.equal(collectedEvents.length, 1);
    assert.equal(collectedEvents[0][0], 0);
    assert.equal(collectedEvents[0][1], model.activeOrders[0]);
    assert.equal(collectedEvents[0][2].instanceId, 'a#0');
    assert.equal(completedEvents.length, 0);

    const second = model.handleSceneItemClick({ instanceId: 'b#1' });
    assert.deepEqual(second, { target: 'order', slotIndex: 0 });
    assert.equal(model.activeOrders[0]!.collectedCount, 2);
    assert.equal(model.activeOrders[0]!.completed, true);
    assert.equal(completedEvents.length, 1);
    assert.equal(completedEvents[0][0], 0);
    assert.equal(completedEvents[0][1], model.activeOrders[0]);
    // 不自动补位：仍保留已完成订单，nextOrderIndex 不变
    assert.equal(model.activeOrders[0]!.completed, true);
    assert.equal(model.nextOrderIndex, 2);

    // 第二个激活槽也能匹配
    const third = model.handleSceneItemClick({ instanceId: 'c#2' });
    assert.deepEqual(third, { target: 'order', slotIndex: 1 });
    assert.equal(model.activeOrders[1]!.completed, true);
    assert.equal(completedEvents.length, 2);
});

test('handleSceneItemClick 不匹配订单：进入暂存篮、派发 ITEM_ADDED_TO_BASKET，放满最后一个槽立即 BASKET_FULL', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [{ type: '1', count: 1 }],
            content: makeContent('9', 4),
        })
    );
    model.unlockedBasketSlots = 2;
    const addedEvents: any[] = [];
    let basketFullCount = 0;
    EventManager.instance.on(GameEvent.ITEM_ADDED_TO_BASKET, (...a: any[]) => addedEvents.push(a), TestTarget);
    EventManager.instance.on(GameEvent.BASKET_FULL, () => basketFullCount++, TestTarget);

    const first = model.handleSceneItemClick({ instanceId: '9-0#0' });
    assert.deepEqual(first, { target: 'basket', slotIndex: 0 });
    assert.deepEqual(model.basketItems, [{ instanceId: '9-0#0', type: '9', assetId: '9-1' }]);
    assert.equal(model.remainingSceneItems, 3);
    assert.equal(addedEvents.length, 1);
    assert.equal(addedEvents[0][0], 0);
    assert.equal(basketFullCount, 0);

    const second = model.handleSceneItemClick({ instanceId: '9-1#1' });
    assert.deepEqual(second, { target: 'basket', slotIndex: 1 });
    assert.equal(model.basketItems.length, 2);
    assert.equal(addedEvents.length, 2);
    assert.equal(addedEvents[1][0], 1);
    assert.equal(basketFullCount, 1);

    // 放满后继续不匹配点击：blocked，物品回到棋盘且剩余数量恢复
    const snapshotBoard = model.boardItems.length;
    const blocked = model.handleSceneItemClick({ instanceId: '9-2#2' });
    assert.deepEqual(blocked, { target: 'blocked', slotIndex: -1 });
    assert.equal(model.basketItems.length, 2);
    assert.equal(model.boardItems.length, snapshotBoard);
    assert.equal(model.boardItems[model.boardItems.length - 1].instanceId, '9-2#2');
    assert.equal(model.remainingSceneItems, 2);
});

test('handleSceneItemClick 在暂停/已结算/非进行中/不存在物品时返回 invalid 且数据不变', () => {
    const model = new GameModel();
    model.initLevel(makeLevel());
    const snapshot = () =>
        JSON.stringify({
            board: model.boardItems,
            basket: model.basketItems,
            orders: model.activeOrders,
            remaining: model.remainingSceneItems,
        });
    const before = snapshot();

    assert.deepEqual(model.handleSceneItemClick({ instanceId: 'not-exist' }), { target: 'invalid', slotIndex: -1 });
    assert.equal(snapshot(), before);

    model.isPaused = true;
    assert.deepEqual(model.handleSceneItemClick({ instanceId: '101-1#0' }), { target: 'invalid', slotIndex: -1 });
    assert.equal(snapshot(), before);
    model.isPaused = false;

    model.isSettled = true;
    assert.deepEqual(model.handleSceneItemClick({ instanceId: '101-1#0' }), { target: 'invalid', slotIndex: -1 });
    assert.equal(snapshot(), before);
    model.isSettled = false;

    model.status = 'win';
    assert.deepEqual(model.handleSceneItemClick({ instanceId: '101-1#0' }), { target: 'invalid', slotIndex: -1 });
    assert.equal(snapshot(), before);

    const idle = new GameModel();
    assert.deepEqual(idle.handleSceneItemClick({ instanceId: '101-1#0' }), { target: 'invalid', slotIndex: -1 });
});

test('handleSceneItemClick 在暂存篮容量为 0 时返回 blocked 并把物品放回棋盘', () => {
    const model = new GameModel();
    model.initLevel(makeLevel({ orders: [{ type: '1', count: 1 }] }));
    model.unlockedBasketSlots = 0;
    const beforeRemaining = model.remainingSceneItems;
    const beforeCount = model.boardItems.length;

    const result = model.handleSceneItemClick({ instanceId: '103-1#3' });
    assert.deepEqual(result, { target: 'blocked', slotIndex: -1 });
    assert.equal(model.basketItems.length, 0);
    assert.equal(model.boardItems.length, beforeCount);
    assert.equal(model.remainingSceneItems, beforeRemaining);
    assert.equal(model.boardItems[model.boardItems.length - 1].instanceId, '103-1#3');
});

// ===================== flushBasketForOrder =====================

test('flushBasketForOrder：扣匹配物品、返回 matched，不足不加完；凑满则 completed 并 emit ORDER_COMPLETED', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '2', count: 1 },
                { type: '3', count: 1 },
                { type: '1', count: 3 },
            ],
            content: [
                ...makeContent('1', 3),
                { instanceId: 'o#9', type: '9', assetId: '9-1', x: 0, y: 0 },
            ],
        })
    );
    // 初始激活 2(槽0)、3(槽1)，类型 1 未激活 → 点击进篮子
    model.handleSceneItemClick({ instanceId: '1-0#0' });
    model.handleSceneItemClick({ instanceId: '1-1#1' });
    model.handleSceneItemClick({ instanceId: '1-2#2' });
    assert.equal(model.basketItems.length, 3);

    // 槽 0 填入类型 1 / 目标 3
    model.nextOrderIndex = 2;
    const newOrder = model.fillOrderSlot(0);
    assert.ok(newOrder);
    assert.equal(newOrder!.type, '1');

    let completedCount = 0;
    EventManager.instance.on(GameEvent.ORDER_COMPLETED, () => completedCount++, TestTarget);

    const matched = model.flushBasketForOrder(0);
    assert.equal(matched.length, 3);
    assert.equal(model.basketItems.length, 0);
    assert.equal(newOrder!.collectedCount, 3);
    assert.equal(newOrder!.completed, true);
    assert.equal(completedCount, 1);

    // 已完成槽返回空
    assert.deepEqual(model.flushBasketForOrder(0), []);
    assert.deepEqual(model.flushBasketForOrder(2), []);
});

test('flushBasketForOrder：篮子不足时只吸取已有物品且不完成、不派发 ORDER_COMPLETED', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '2', count: 1 },
                { type: '3', count: 1 },
                { type: '1', count: 3 },
            ],
            content: makeContent('1', 2),
        })
    );
    model.handleSceneItemClick({ instanceId: '1-0#0' });
    model.handleSceneItemClick({ instanceId: '1-1#1' });
    model.nextOrderIndex = 2;
    const newOrder = model.fillOrderSlot(0)!;
    let completedCount = 0;
    EventManager.instance.on(GameEvent.ORDER_COMPLETED, () => completedCount++, TestTarget);

    const matched = model.flushBasketForOrder(0);
    assert.equal(matched.length, 2);
    assert.equal(newOrder.collectedCount, 2);
    assert.equal(newOrder.completed, false);
    assert.equal(model.basketItems.length, 0);
    assert.equal(completedCount, 0);
});

// ===================== 解锁、磁铁 =====================

test('unlockOrderSlot：解锁第 3 槽并填充下一条订单同时自动抵扣篮子；达到上限返回 false', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '2', count: 1 },
                { type: '3', count: 1 },
                { type: '1', count: 2 },
                { type: '4', count: 1 },
            ],
            content: makeContent('1', 3),
        })
    );
    model.handleSceneItemClick({ instanceId: '1-0#0' });
    model.handleSceneItemClick({ instanceId: '1-1#1' });
    let completedCount = 0;
    EventManager.instance.on(GameEvent.ORDER_COMPLETED, () => completedCount++, TestTarget);

    assert.equal(model.unlockOrderSlot(), true);
    assert.equal(model.unlockedOrderSlots, 3);
    assert.equal(model.activeOrders[2]?.type, '1');
    assert.equal(model.activeOrders[2]?.collectedCount, 2);
    assert.equal(model.activeOrders[2]?.completed, true);
    assert.equal(model.basketItems.length, 0);
    assert.equal(completedCount, 1);

    assert.equal(model.unlockOrderSlot(), false);
    assert.equal(model.unlockedOrderSlots, 3);
});

test('unlockBasketSlot：从 5 解锁到 7，达到上限返回 false', () => {
    const model = new GameModel();
    model.initLevel(makeLevel());
    assert.equal(model.unlockedBasketSlots, 5);
    assert.equal(model.unlockBasketSlot(), true);
    assert.equal(model.unlockedBasketSlots, 6);
    assert.equal(model.unlockBasketSlot(), true);
    assert.equal(model.unlockedBasketSlots, 7);
    assert.equal(model.unlockBasketSlot(), false);
    assert.equal(model.unlockedBasketSlots, 7);
});

test('fillOrderFull：先消耗篮子同类型物品，再计算需要从场景移除的数量并完成订单', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '2', count: 1 },
                { type: '3', count: 1 },
                { type: '1', count: 3 },
            ],
            content: makeContent('1', 4),
        })
    );
    // 类型 1 未激活，先放入 4 件到篮子
    for (let i = 0; i < 4; i++) {
        model.handleSceneItemClick({ instanceId: `1-${i}#${i}` });
    }
    model.unlockedBasketSlots = 7;
    assert.equal(model.basketItems.length, 4);

    // 直接把第 3 条订单放入槽 2（不经过 unlock 自动 flush）
    model.nextOrderIndex = 2;
    model.fillOrderSlot(2);
    let completedCount = 0;
    EventManager.instance.on(GameEvent.ORDER_COMPLETED, () => completedCount++, TestTarget);

    const remainingBefore = model.remainingSceneItems;
    const res = model.fillOrderFull(2);
    assert.deepEqual(res, { type: '1', needFromScene: 0 });
    assert.equal(model.activeOrders[2]!.collectedCount, 3);
    assert.equal(model.activeOrders[2]!.completed, true);
    assert.equal(model.basketItems.length, 1);
    assert.equal(model.remainingSceneItems, remainingBefore);
    assert.equal(completedCount, 1);

    assert.equal(model.fillOrderFull(2), null);
    assert.equal(model.fillOrderFull(5), null);
});

test('fillOrderFull：篮子不足时 needFromScene 正确并扣减 remainingSceneItems（下限 0）', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '2', count: 1 },
                { type: '3', count: 1 },
                { type: '1', count: 3 },
                { type: '4', count: 2 },
            ],
            content: makeContent('1', 1),
        })
    );
    model.handleSceneItemClick({ instanceId: '1-0#0' });
    model.nextOrderIndex = 2;
    model.fillOrderSlot(2);
    const before = model.remainingSceneItems;

    const res = model.fillOrderFull(2);
    assert.deepEqual(res, { type: '1', needFromScene: 2 });
    assert.equal(model.activeOrders[2]!.collectedCount, 3);
    assert.equal(model.activeOrders[2]!.completed, true);
    assert.equal(model.remainingSceneItems, Math.max(0, before - 2));
    assert.equal(model.basketItems.length, 0);

    // 已满足 collected === target 但未 completed 时返回 null
    model.activeOrders[0]!.collectedCount = model.activeOrders[0]!.targetCount;
    assert.equal(model.fillOrderFull(0), null);
});

// ===================== 完成判定与结算 =====================

test('isAllOrdersCompleted：订单未发完、激活未完成、全部完成为 null 时分别返回正确结果', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '2', count: 1 },
                { type: '3', count: 1 },
                { type: '1', count: 1 },
            ],
            content: makeContent('1', 1),
        })
    );
    assert.equal(model.isAllOrdersCompleted(), false);

    model.nextOrderIndex = model.allOrders.length;
    assert.equal(model.isAllOrdersCompleted(), false);
    model.activeOrders[0]!.completed = true;
    model.activeOrders[1]!.completed = true;
    model.activeOrders[2] = null;
    assert.equal(model.isAllOrdersCompleted(), true);

    model.activeOrders[2] = { type: '1', targetCount: 1, collectedCount: 0, completed: false };
    assert.equal(model.isAllOrdersCompleted(), false);
    model.activeOrders[2].completed = true;
    assert.equal(model.isAllOrdersCompleted(), true);
});

test('calculateStars 与 settleWin：按阈值边界返回星级、记账、解锁照片并派发事件；重复调用返回 0', () => {
    const model = new GameModel();
    model.initLevel(makeLevel({ levelId: 6, levelName: '相册关' }));
    model.threeStarTime = 90;
    model.twoStarTime = 150;

    model.elapsedSeconds = 90;
    assert.equal(model.calculateStars(), 3);
    model.elapsedSeconds = 90.01;
    assert.equal(model.calculateStars(), 2);
    model.elapsedSeconds = 150;
    assert.equal(model.calculateStars(), 2);
    model.elapsedSeconds = 150.01;
    assert.equal(model.calculateStars(), 1);

    const originalPhotos = ConfigLoader.albumPhotos;
    ConfigLoader.albumPhotos = [
        {
            level: 6,
            photoId: 'photo-test-6',
            theme: 1,
            themeName: '测试主题',
            slot: 1,
            image: 'texture/album/img_photo_1',
        },
    ];
    const winEvents: any[] = [];
    let progressEvents = 0;
    const photoEvents: string[] = [];
    const onWin = (...args: any[]) => winEvents.push(args);
    const onProgress = () => {
        progressEvents++;
    };
    const onPhoto = (id: string) => photoEvents.push(id);
    EventManager.instance.on(GameEvent.LEVEL_WIN, onWin, TestTarget);
    EventManager.instance.on(GameEvent.LEVEL_PROGRESS_CHANGED, onProgress, TestTarget);
    EventManager.instance.on(GameEvent.ALBUM_PHOTO_UNLOCKED, onPhoto, TestTarget);
    try {
        model.elapsedSeconds = 90;
        const stars = model.settleWin();
        assert.equal(stars, 3);
        assert.equal(model.isSettled, true);
        assert.equal(model.status, 'win');
        assert.equal(UserData.instance.data.currentLevel, 7);
        assert.equal(UserData.instance.data.maxUnlockedLevel, 7);
        assert.equal(UserData.instance.data.levelStars[6], 3);
        assert.equal(UserData.instance.data.levelBestTimes[6], 90);
        assert.ok(UserData.instance.data.unlockedPhotos.includes('photo-test-6'));
        assert.deepEqual(winEvents, [[6, 3, 90]]);
        assert.equal(progressEvents, 1);
        assert.deepEqual(photoEvents, ['photo-test-6']);

        assert.equal(model.settleWin(), 0);
        assert.equal(winEvents.length, 1);
        assert.equal(progressEvents, 1);
        assert.equal(photoEvents.length, 1);
    } finally {
        ConfigLoader.albumPhotos = originalPhotos;
        EventManager.instance.off(GameEvent.LEVEL_WIN, onWin, TestTarget);
        EventManager.instance.off(GameEvent.LEVEL_PROGRESS_CHANGED, onProgress, TestTarget);
        EventManager.instance.off(GameEvent.ALBUM_PHOTO_UNLOCKED, onPhoto, TestTarget);
    }
});

test('settleFail：置 isSettled/status=fail 并派发 LEVEL_FAIL，重复调用不重复发', () => {
    const model = new GameModel();
    model.initLevel(makeLevel());
    const reasons: string[] = [];
    EventManager.instance.on(GameEvent.LEVEL_FAIL, (reason: string) => reasons.push(reason), TestTarget);

    model.settleFail('basket_full');
    assert.equal(model.isSettled, true);
    assert.equal(model.status, 'fail');
    assert.deepEqual(reasons, ['basket_full']);

    model.settleFail('other');
    assert.deepEqual(reasons, ['basket_full']);
});

// ===================== 复活、清篮、GM =====================

test('revive：非 fail 返回空；fail 后清空篮子退回棋盘、恢复 playing 并派发事件', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [{ type: '1', count: 1 }],
            content: [
                { instanceId: '9-1#0', type: '9', assetId: '9-1', x: 0, y: 0 },
                { instanceId: '1-1#1', type: '1', assetId: '1-1', x: 0, y: 0 },
            ],
        })
    );
    model.unlockedBasketSlots = 1;
    assert.deepEqual(model.revive(), []);
    assert.equal(model.reviveCount, 0);

    model.handleSceneItemClick({ instanceId: '9-1#0' });
    model.settleFail('basket_full');
    assert.equal(model.status, 'fail');
    const basketCleared: number[] = [];
    const reviveEvents: any[] = [];
    EventManager.instance.on(GameEvent.BASKET_CLEARED, () => basketCleared.push(1), TestTarget);
    EventManager.instance.on(GameEvent.LEVEL_REVIVE, (...a: any[]) => reviveEvents.push(a), TestTarget);

    const returned = model.revive();
    assert.deepEqual(returned, [{ instanceId: '9-1#0', type: '9', assetId: '9-1' }]);
    assert.equal(model.status, 'playing');
    assert.equal(model.isSettled, false);
    assert.equal(model.reviveCount, 1);
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.remainingSceneItems, 2);
    assert.equal(model.boardItems[model.boardItems.length - 1].instanceId, '9-1#0');
    assert.equal(basketCleared.length, 1);
    assert.equal(reviveEvents.length, 1);
    assert.deepEqual(reviveEvents[0][0], returned);

    // 退回物品可再次点击进入暂存篮
    const again = model.handleSceneItemClick({ instanceId: '9-1#0' });
    assert.deepEqual(again, { target: 'basket', slotIndex: 0 });
});

test('clearBasketToBoard：playing 时退回全部物品并派发 BASKET_CLEARED（不触发 LEVEL_REVIVE）；fail/settled 返回空', () => {
    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [{ type: '1', count: 1 }],
            content: makeContent('9', 3),
        })
    );
    model.handleSceneItemClick({ instanceId: '9-0#0' });
    model.handleSceneItemClick({ instanceId: '9-1#1' });
    let cleared = 0;
    let revived = 0;
    EventManager.instance.on(GameEvent.BASKET_CLEARED, () => cleared++, TestTarget);
    EventManager.instance.on(GameEvent.LEVEL_REVIVE, () => revived++, TestTarget);

    const returned = model.clearBasketToBoard();
    assert.equal(returned.length, 2);
    assert.equal(model.basketItems.length, 0);
    assert.equal(model.remainingSceneItems, 3);
    assert.equal(model.boardItems.length, 3);
    assert.equal(model.status, 'playing');
    assert.equal(cleared, 1);
    assert.equal(revived, 0);

    model.handleSceneItemClick({ instanceId: '9-0#0' });
    model.settleFail('basket_full');
    const before = JSON.stringify(model.basketItems);
    assert.deepEqual(model.clearBasketToBoard(), []);
    assert.equal(JSON.stringify(model.basketItems), before);
});

test('forceWin：满足条件时标记激活订单完成、nextOrderIndex 到末尾、status=win，isSettled 保留给 settleWin', () => {
    const idle = new GameModel();
    assert.equal(idle.forceWin(), false);
    assert.equal(idle.status, 'idle');

    const paused = new GameModel();
    paused.initLevel(makeLevel());
    paused.isPaused = true;
    assert.equal(paused.forceWin(), false);
    assert.equal(paused.status, 'playing');
    assert.equal(paused.activeOrders[0]!.completed, false);

    const settled = new GameModel();
    settled.initLevel(makeLevel());
    settled.isSettled = true;
    assert.equal(settled.forceWin(), false);
    assert.equal(settled.status, 'playing');

    const model = new GameModel();
    model.initLevel(
        makeLevel({
            orders: [
                { type: '1', count: 2 },
                { type: '2', count: 1 },
                { type: '3', count: 1 },
            ],
        })
    );
    assert.equal(model.forceWin(), true);
    assert.equal(model.status, 'win');
    assert.equal(model.isSettled, false);
    assert.equal(model.nextOrderIndex, model.allOrders.length);
    for (const order of model.activeOrders) {
        if (order) {
            assert.equal(order.completed, true);
            assert.equal(order.collectedCount, order.targetCount);
        }
    }
    assert.equal(model.isAllOrdersCompleted(), true);
    assert.equal(model.forceWin(), false);

    // 配合 settleWin 可正常拿到星级并记账
    const stars = model.settleWin();
    assert.equal(stars, 3);
    assert.equal(model.isSettled, true);
    assert.equal(UserData.instance.data.levelStars[1], 3);
});
