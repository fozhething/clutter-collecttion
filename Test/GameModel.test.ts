/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigLoader, LevelConfig } from '../assets/scripts/core/ConfigLoader';
import { GameModel } from '../assets/scripts/game/GameModel';
import { installDefaultBundleLoader, resetMock } from './helpers';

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

function makeClosureConfig(overrides: Record<string, any> = {}): LevelConfig {
    return makeLevel({
        levelId: 90,
        levelName: '闭环测试',
        activeOrderSlots: 1,
        basketCapacity: 1,
        orders: [
            { type: '1', count: 1 },
            { type: '2', count: 1 },
        ],
        content: [
            { instanceId: '1-1#0', type: '1', assetId: '1-1', x: 0, y: 0, scaleX: 1, scaleY: 1, angle: 0 },
            { instanceId: '2-1#1', type: '2', assetId: '2-1', x: 0, y: 0, scaleX: 1, scaleY: 1, angle: 0 },
            { instanceId: '3-1#2', type: '3', assetId: '3-1', x: 0, y: 0, scaleX: 1, scaleY: 1, angle: 0 },
        ],
        ...overrides,
    });
}

// ===================== 基础初始化 =====================

test('initLevel 用归一化配置创建订单队列、当前订单、空篮子与运行状态', () => {
    const model = new GameModel();
    model.initLevel(makeLevel());

    assert.equal(model.levelId, 1);
    assert.equal(model.levelName, '测试关');
    assert.equal(model.status, 'playing');
    assert.equal(model.activeOrderSlots, 2);
    assert.equal(model.basketCapacity, 5);

    assert.deepEqual(model.orderQueue, [
        { type: '101', targetCount: 2, collectedCount: 0 },
        { type: '102', targetCount: 1, collectedCount: 0 },
        { type: '103', targetCount: 1, collectedCount: 0 },
    ]);
    assert.equal(model.currentOrder, model.orderQueue[0]);
    assert.equal(model.currentOrder?.type, '101');
    assert.equal(model.currentOrder?.targetCount, 2);
    assert.equal(model.currentOrder?.collectedCount, 0);
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 5);
    assert.equal(model.boardItems.length, 4);
});

test('每次 initLevel 都重新创建可变数据，上一关的计数、篮子和队列不会残留', () => {
    const model = new GameModel();
    model.initLevel(makeLevel());

    const firstQueue = model.orderQueue;
    model.currentOrder!.collectedCount = 2;
    model.basketItems.push({ instanceId: '1-1#0', type: '1', assetId: '1-1' });
    model.boardItems.pop();
    model.orderQueue.push({ type: 'ghost', targetCount: 1, collectedCount: 0 });

    const second = makeLevel({
        levelId: 2,
        levelName: '第二关',
        orders: [
            { type: '621', count: 4 },
            { type: '101', count: 4 },
        ],
        content: [{ instanceId: '621-1#0', type: '621', assetId: '621-1', x: 1, y: 2 }],
    });
    model.initLevel(second);

    assert.notEqual(model.orderQueue, firstQueue);
    assert.equal(model.orderQueue.length, 2);
    assert.ok(model.orderQueue.every((order) => order.collectedCount === 0));
    assert.equal(model.orderQueue[0].type, '621');
    assert.equal(model.currentOrder, model.orderQueue[0]);
    assert.equal(model.levelId, 2);
    assert.equal(model.levelName, '第二关');
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 5);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['621-1#0']
    );
});

test('重复进入同一关不会叠加订单、篮子物品或棋盘物品', () => {
    const model = new GameModel();
    const config = makeLevel();

    model.initLevel(config);
    model.currentOrder!.collectedCount = 1;
    model.basketItems.push({ instanceId: '1-1#0', type: '1', assetId: '1-1' });
    model.boardItems.pop();
    const previousQueue = model.orderQueue;

    model.initLevel(config);

    assert.notEqual(model.orderQueue, previousQueue);
    assert.equal(model.orderQueue.length, 3);
    assert.ok(model.orderQueue.every((order) => order.collectedCount === 0));
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.boardItems.length, 4);
    assert.equal(model.getEmptyBasketSlotCount(), 5);
});

test('initLevel 不修改传入的配置对象，模型数据与配置解耦', () => {
    const config = makeLevel();
    const snapshot = JSON.parse(JSON.stringify(config));
    const model = new GameModel();

    model.initLevel(config);
    model.orderQueue[0].targetCount = 100;
    model.orderQueue.push({ type: 'ghost', targetCount: 1, collectedCount: 0 });
    model.levelName = '被改写';
    model.boardItems[0].instanceId = 'changed';

    assert.deepEqual(config, snapshot);
    assert.equal(config.orders[0].count, 2);
});

test('orders 为空时 currentOrder 为 null，其余状态正常初始化', () => {
    const model = new GameModel();
    model.initLevel(makeLevel({ orders: [], content: [] }));

    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
    assert.equal(model.status, 'playing');
    assert.equal(model.getEmptyBasketSlotCount(), 5);
});

test('配置缺少 orders 数组时不抛错，按空队列处理', () => {
    const model = new GameModel();
    const config = makeLevel();
    delete (config as any).orders;
    model.initLevel(config as any);

    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
    assert.equal(model.basketCapacity, 5);
});

test('initLevel 传入空配置时抛出明确错误', () => {
    const model = new GameModel();
    assert.throws(() => model.initLevel(null as any), /需要有效的关卡配置/);
    assert.throws(() => model.initLevel(undefined as any), /需要有效的关卡配置/);
});

test('getEmptyBasketSlotCount 在篮子装满或超出容量时最小为 0', () => {
    const model = new GameModel();
    model.initLevel(makeLevel({ basketCapacity: 2 }));

    model.basketItems.push({ instanceId: 'a', type: '1', assetId: '1-1' });
    assert.equal(model.getEmptyBasketSlotCount(), 1);

    model.basketItems.push({ instanceId: 'b', type: '2', assetId: '2-1' });
    assert.equal(model.getEmptyBasketSlotCount(), 0);

    model.basketItems.push({ instanceId: 'c', type: '3', assetId: '3-1' });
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
    assert.deepEqual(model.boardItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
});

// ===================== 第二阶段：点击与收集闭环 =====================

test('initLevel 把 content 复制到 boardItems，修改模型物品不影响入参配置', () => {
    const config = makeClosureConfig();
    const model = new GameModel();
    model.initLevel(config);

    assert.deepEqual(model.boardItems, [
        { instanceId: '1-1#0', type: '1', assetId: '1-1' },
        { instanceId: '2-1#1', type: '2', assetId: '2-1' },
        { instanceId: '3-1#2', type: '3', assetId: '3-1' },
    ]);
    assert.notEqual(model.boardItems, config.content);
    assert.notEqual(model.boardItems[0], config.content[0]);

    model.boardItems[0].instanceId = 'changed';
    model.boardItems[0].type = 'changed';
    model.boardItems.pop();

    assert.equal(config.content.length, 3);
    assert.equal(config.content[0].instanceId, '1-1#0');
    assert.equal(config.content[0].type, '1');
});

test('点击匹配激活订单的物品：返回 order、移除棋盘物品并累加计数', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            orders: [{ type: '1', count: 2 }],
            content: [
                { instanceId: '1-1#0', type: '1', assetId: '1-1', x: 0, y: 0 },
                { instanceId: '1-2#1', type: '1', assetId: '1-2', x: 0, y: 0 },
            ],
        })
    );

    const result = model.clickItem('1-1#0');

    assert.equal(result.target, 'order');
    assert.deepEqual(result.item, { instanceId: '1-1#0', type: '1', assetId: '1-1' });
    assert.equal(model.orderQueue[0].collectedCount, 1);
    assert.equal(model.status, 'playing');
    assert.equal(result.status, 'playing');
    assert.deepEqual(result.completedOrderTypes, []);
    assert.deepEqual(result.consumedFromBasket, []);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['1-2#1']
    );
});

test('点击不匹配激活订单的物品进入暂存篮：返回 basket，篮空槽减少', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());

    const result = model.clickItem('3-1#2');

    assert.equal(result.target, 'basket');
    assert.equal(result.status, 'playing');
    assert.deepEqual(result.item, { instanceId: '3-1#2', type: '3', assetId: '3-1' });
    assert.deepEqual(model.basketItems, [{ instanceId: '3-1#2', type: '3', assetId: '3-1' }]);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
    assert.deepEqual(result.completedOrderTypes, []);
    assert.deepEqual(result.consumedFromBasket, []);
    assert.equal(model.boardItems.some((item) => item.instanceId === '3-1#2'), false);
});

test('篮满后点击不匹配物品判负，物品仍从棋盘移除，之后任何点击不再改数据', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());

    assert.equal(model.clickItem('3-1#2').target, 'basket');
    const failResult = model.clickItem('2-1#1');

    assert.equal(failResult.target, 'none');
    assert.equal(failResult.status, 'fail');
    assert.deepEqual(failResult.item, { instanceId: '2-1#1', type: '2', assetId: '2-1' });
    assert.deepEqual(failResult.completedOrderTypes, []);
    assert.deepEqual(failResult.consumedFromBasket, []);
    assert.equal(model.status, 'fail');
    assert.deepEqual(model.basketItems, [{ instanceId: '3-1#2', type: '3', assetId: '3-1' }]);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['1-1#0']
    );

    const snapshot = JSON.stringify({
        boardItems: model.boardItems,
        basketItems: model.basketItems,
        orderQueue: model.orderQueue,
        currentOrder: model.currentOrder,
        status: model.status,
    });

    const afterFail = model.clickItem('1-1#0');
    assert.equal(afterFail.target, 'none');
    assert.equal(afterFail.item, null);
    assert.equal(afterFail.status, 'fail');
    assert.deepEqual(afterFail.completedOrderTypes, []);
    assert.deepEqual(afterFail.consumedFromBasket, []);
    assert.equal(
        JSON.stringify({
            boardItems: model.boardItems,
            basketItems: model.basketItems,
            orderQueue: model.orderQueue,
            currentOrder: model.currentOrder,
            status: model.status,
        }),
        snapshot
    );
});

test('点击不存在的 instanceId：返回无效结果且不改变模型数据', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());
    const snapshot = JSON.stringify({
        boardItems: model.boardItems,
        basketItems: model.basketItems,
        orderQueue: model.orderQueue,
        currentOrder: model.currentOrder,
        status: model.status,
    });

    const result = model.clickItem('not-exist');

    assert.equal(result.target, 'none');
    assert.equal(result.item, null);
    assert.equal(result.status, 'playing');
    assert.deepEqual(result.completedOrderTypes, []);
    assert.deepEqual(result.consumedFromBasket, []);
    assert.equal(
        JSON.stringify({
            boardItems: model.boardItems,
            basketItems: model.basketItems,
            orderQueue: model.orderQueue,
            currentOrder: model.currentOrder,
            status: model.status,
        }),
        snapshot
    );
});

test('订单完成后从队列移除、currentOrder 指向下一单，队列清空时判胜', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            basketCapacity: 2,
            orders: [
                { type: '1', count: 1 },
                { type: '2', count: 1 },
            ],
            content: [
                { instanceId: '1-1#0', type: '1', assetId: '1-1', x: 0, y: 0 },
                { instanceId: '2-1#1', type: '2', assetId: '2-1', x: 0, y: 0 },
            ],
        })
    );

    const first = model.clickItem('1-1#0');
    assert.equal(first.target, 'order');
    assert.deepEqual(first.completedOrderTypes, ['1']);
    assert.equal(first.status, 'playing');
    assert.deepEqual(
        model.orderQueue.map((order) => order.type),
        ['2']
    );
    assert.equal(model.currentOrder, model.orderQueue[0]);
    assert.equal(model.currentOrder?.type, '2');
    assert.equal(model.status, 'playing');

    const second = model.clickItem('2-1#1');
    assert.equal(second.target, 'order');
    assert.deepEqual(second.completedOrderTypes, ['2']);
    assert.equal(second.status, 'win');
    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
    assert.equal(model.status, 'win');
    assert.deepEqual(model.boardItems, []);
});

test('多订单槽：匹配第二个激活订单也能交付，完成第一个后下一单补位', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            activeOrderSlots: 2,
            basketCapacity: 2,
            orders: [
                { type: '1', count: 1 },
                { type: '2', count: 1 },
                { type: '3', count: 1 },
            ],
        })
    );

    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['1', '2']
    );

    const secondOrderResult = model.clickItem('2-1#1');
    assert.equal(secondOrderResult.target, 'order');
    assert.deepEqual(secondOrderResult.completedOrderTypes, ['2']);
    assert.equal(secondOrderResult.status, 'playing');
    assert.deepEqual(
        model.orderQueue.map((order) => order.type),
        ['1', '3']
    );
    assert.equal(model.currentOrder?.type, '1');
    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['1', '3']
    );

    const firstOrderResult = model.clickItem('1-1#0');
    assert.deepEqual(firstOrderResult.completedOrderTypes, ['1']);
    assert.equal(firstOrderResult.status, 'playing');
    assert.deepEqual(
        model.orderQueue.map((order) => order.type),
        ['3']
    );
    assert.equal(model.currentOrder?.type, '3');
    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['3']
    );
});

test('新订单补位自动抵扣篮子物品并连续完成直至胜利', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());

    assert.equal(model.clickItem('2-1#1').target, 'basket');
    assert.deepEqual(model.basketItems, [{ instanceId: '2-1#1', type: '2', assetId: '2-1' }]);

    const result = model.clickItem('1-1#0');

    assert.equal(result.target, 'order');
    assert.deepEqual(result.completedOrderTypes, ['1', '2']);
    assert.deepEqual(result.consumedFromBasket, [{ instanceId: '2-1#1', type: '2', assetId: '2-1' }]);
    assert.equal(result.status, 'win');
    assert.equal(model.status, 'win');
    assert.deepEqual(model.basketItems, []);
    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
    assert.equal(model.getEmptyBasketSlotCount(), 1);
});

test('连续自动抵扣：篮中多个物品依次满足后续订单，completedOrderTypes 连续记录直至 win', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            basketCapacity: 2,
            orders: [
                { type: '1', count: 1 },
                { type: '2', count: 1 },
                { type: '3', count: 1 },
            ],
        })
    );

    assert.equal(model.clickItem('2-1#1').target, 'basket');
    assert.equal(model.clickItem('3-1#2').target, 'basket');
    assert.deepEqual(
        model.basketItems.map((item) => item.instanceId),
        ['2-1#1', '3-1#2']
    );

    const result = model.clickItem('1-1#0');

    assert.equal(result.target, 'order');
    assert.deepEqual(result.completedOrderTypes, ['1', '2', '3']);
    assert.deepEqual(result.consumedFromBasket, [
        { instanceId: '2-1#1', type: '2', assetId: '2-1' },
        { instanceId: '3-1#2', type: '3', assetId: '3-1' },
    ]);
    assert.equal(result.status, 'win');
    assert.equal(model.status, 'win');
    assert.deepEqual(model.basketItems, []);
    assert.deepEqual(model.orderQueue, []);
    assert.equal(model.currentOrder, null);
});

test('篮子容量为 0 时点击不匹配物品直接判负', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            basketCapacity: 0,
            orders: [{ type: '1', count: 1 }],
            content: [
                { instanceId: '1-1#0', type: '1', assetId: '1-1', x: 0, y: 0 },
                { instanceId: '3-1#1', type: '3', assetId: '3-1', x: 0, y: 0 },
            ],
        })
    );

    const result = model.clickItem('3-1#1');

    assert.equal(result.target, 'none');
    assert.equal(result.status, 'fail');
    assert.deepEqual(result.item, { instanceId: '3-1#1', type: '3', assetId: '3-1' });
    assert.equal(model.status, 'fail');
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
    assert.equal(model.orderQueue[0].collectedCount, 0);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['1-1#0']
    );
});

test('win 后任何点击返回 item 为 null 且不再改数据', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());
    model.clickItem('2-1#1');
    model.clickItem('1-1#0');
    assert.equal(model.status, 'win');

    const snapshot = JSON.stringify({
        boardItems: model.boardItems,
        basketItems: model.basketItems,
        orderQueue: model.orderQueue,
        currentOrder: model.currentOrder,
        status: model.status,
    });

    const result = model.clickItem('3-1#2');
    assert.equal(result.target, 'none');
    assert.equal(result.item, null);
    assert.equal(result.status, 'win');
    assert.deepEqual(result.completedOrderTypes, []);
    assert.deepEqual(result.consumedFromBasket, []);
    assert.equal(
        JSON.stringify({
            boardItems: model.boardItems,
            basketItems: model.basketItems,
            orderQueue: model.orderQueue,
            currentOrder: model.currentOrder,
            status: model.status,
        }),
        snapshot
    );
});

test('getActiveOrders 在槽位多于订单数、订单清空或槽位为 0 时返回合理切片', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            activeOrderSlots: 5,
            basketCapacity: 2,
            orders: [
                { type: '1', count: 1 },
                { type: '2', count: 1 },
            ],
            content: [
                { instanceId: '1-1#0', type: '1', assetId: '1-1', x: 0, y: 0 },
                { instanceId: '2-1#1', type: '2', assetId: '2-1', x: 0, y: 0 },
            ],
        })
    );

    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['1', '2']
    );

    model.clickItem('1-1#0');
    model.clickItem('2-1#1');
    assert.equal(model.status, 'win');
    assert.deepEqual(model.getActiveOrders(), []);

    const zeroSlotModel = new GameModel();
    zeroSlotModel.initLevel(
        makeClosureConfig({
            activeOrderSlots: 0,
            orders: [
                { type: '1', count: 1 },
                { type: '2', count: 1 },
            ],
        })
    );
    assert.deepEqual(
        zeroSlotModel.getActiveOrders().map((order) => order.type),
        ['1']
    );
});

test('使用 ConfigLoader.loadLevel(1) 归一化结果初始化模型：5 条订单、25 个唯一 instanceId 物品', async () => {
    resetMock();
    installDefaultBundleLoader();

    const config = await ConfigLoader.loadLevel(1);
    const model = new GameModel();
    model.initLevel(config);

    assert.equal(model.orderQueue.length, 5);
    assert.equal(model.currentOrder?.type, '422');
    assert.equal(model.boardItems.length, 25);
    assert.equal(new Set(model.boardItems.map((item) => item.instanceId)).size, 25);
    assert.equal(model.basketCapacity, 5);
    assert.equal(model.activeOrderSlots, 2);
});
