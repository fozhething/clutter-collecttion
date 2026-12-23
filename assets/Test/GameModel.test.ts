/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GameModel } from '../scripts/GameModel';
import { readLevelJson } from './helpers';

test('initLevel 用第 1 关配置创建订单队列、当前订单、空篮子与运行状态', () => {
    const model = new GameModel();
    model.initLevel(readLevelJson(1));

    assert.equal(model.levelId, 1);
    assert.equal(model.levelName, '文具桌');
    assert.equal(model.status, 'playing');
    assert.equal(model.activeOrderSlots, 1);
    assert.equal(model.basketCapacity, 2);

    assert.deepEqual(model.orderQueue, [
        { type: 'pencil', targetCount: 2, collectedCount: 0 },
        { type: 'eraser', targetCount: 1, collectedCount: 0 },
        { type: 'ruler', targetCount: 1, collectedCount: 0 },
    ]);
    assert.equal(model.currentOrder, model.orderQueue[0]);
    assert.equal(model.currentOrder?.type, 'pencil');
    assert.equal(model.currentOrder?.targetCount, 2);
    assert.equal(model.currentOrder?.collectedCount, 0);

    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 2);
});

test('initLevel 支持第 2 关配置：2 个展示订单槽、3 个篮槽', () => {
    const model = new GameModel();
    model.initLevel(readLevelJson(2));

    assert.equal(model.levelId, 2);
    assert.equal(model.levelName, '零食桌');
    assert.equal(model.activeOrderSlots, 2);
    assert.equal(model.basketCapacity, 3);
    assert.equal(model.orderQueue.length, 3);
    assert.equal(model.currentOrder?.type, 'candy');
    assert.equal(model.currentOrder?.targetCount, 2);
    assert.equal(model.getEmptyBasketSlotCount(), 3);
});

test('每次 initLevel 都重新创建可变数据，上一关的计数、篮子和队列不会残留', () => {
    const model = new GameModel();
    model.initLevel(readLevelJson(1));

    const firstQueue = model.orderQueue;
    model.currentOrder!.collectedCount = 2;
    model.basketItems.push({ instanceId: 'p1', type: 'pencil', assetId: 'pencil' });
    model.orderQueue.push({ type: 'ghost', targetCount: 1, collectedCount: 0 });

    model.initLevel(readLevelJson(2));

    assert.notEqual(model.orderQueue, firstQueue);
    assert.equal(model.orderQueue.length, 3);
    assert.ok(model.orderQueue.every((order) => order.collectedCount === 0));
    assert.equal(model.orderQueue[0].type, 'candy');
    assert.equal(model.currentOrder, model.orderQueue[0]);
    assert.equal(model.levelId, 2);
    assert.equal(model.levelName, '零食桌');
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 3);
});

test('重复进入同一关不会叠加订单或篮子物品', () => {
    const model = new GameModel();
    const config = readLevelJson(1);

    model.initLevel(config);
    model.currentOrder!.collectedCount = 1;
    model.basketItems.push({ instanceId: 'p1', type: 'pencil', assetId: 'pencil' });
    const previousQueue = model.orderQueue;

    model.initLevel(config);

    assert.notEqual(model.orderQueue, previousQueue);
    assert.equal(model.orderQueue.length, 3);
    assert.ok(model.orderQueue.every((order) => order.collectedCount === 0));
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 2);
});

test('initLevel 不修改传入的配置对象，模型数据与配置解耦', () => {
    const config = readLevelJson(1);
    const snapshot = JSON.parse(JSON.stringify(config));
    const model = new GameModel();

    model.initLevel(config);
    model.orderQueue[0].targetCount = 100;
    model.orderQueue.push({ type: 'ghost', targetCount: 1, collectedCount: 0 });
    model.levelName = '被改写';

    assert.deepEqual(config, snapshot);
    assert.equal(config.orders[0].count, 2);
});

test('orders 为空时 currentOrder 为 null，其余状态正常初始化', () => {
    const model = new GameModel();
    model.initLevel({
        levelId: 9,
        levelName: '空关',
        activeOrderSlots: 1,
        basketCapacity: 2,
        orders: [],
        content: [],
    });

    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
    assert.equal(model.status, 'playing');
    assert.equal(model.getEmptyBasketSlotCount(), 2);
});

test('配置缺少 orders 数组时不抛错，按空队列处理', () => {
    const model = new GameModel();
    model.initLevel({
        levelId: 10,
        levelName: '缺字段',
        activeOrderSlots: 1,
        basketCapacity: 1,
        content: [],
    } as any);

    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
    assert.equal(model.basketCapacity, 1);
});

test('initLevel 传入空配置时抛出明确错误', () => {
    const model = new GameModel();
    assert.throws(() => model.initLevel(null as any), /需要有效的关卡配置/);
    assert.throws(() => model.initLevel(undefined as any), /需要有效的关卡配置/);
});

test('getEmptyBasketSlotCount 在篮子装满或超出容量时最小为 0', () => {
    const model = new GameModel();
    model.initLevel(readLevelJson(1)); // 容量 2

    model.basketItems.push({ instanceId: 'a', type: 'pencil', assetId: 'pencil' });
    assert.equal(model.getEmptyBasketSlotCount(), 1);

    model.basketItems.push({ instanceId: 'b', type: 'eraser', assetId: 'eraser' });
    assert.equal(model.getEmptyBasketSlotCount(), 0);

    model.basketItems.push({ instanceId: 'c', type: 'ruler', assetId: 'ruler' });
    assert.equal(model.getEmptyBasketSlotCount(), 0);
});

test('新建的 GameModel 默认状态为 idle 且数据为空', () => {
    const model = new GameModel();

    assert.equal(model.status, 'idle');
    assert.equal(model.levelId, 0);
    assert.equal(model.levelName, '');
    assert.equal(model.currentOrder, null);
    assert.equal(model.activeOrderSlots, 0);
    assert.equal(model.basketCapacity, 0);
    assert.deepEqual(model.orderQueue, []);
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
});
