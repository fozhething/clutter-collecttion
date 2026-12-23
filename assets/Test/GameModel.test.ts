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
    assert.deepEqual(model.boardItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
});

// ===================== 第二阶段：点击与收集闭环 =====================

function makeClosureConfig(overrides: Record<string, any> = {}): any {
    return {
        levelId: 90,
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
        ...overrides,
    };
}

test('initLevel 把 content 复制到 boardItems，修改模型物品不影响入参配置', () => {
    const config = makeClosureConfig();
    const model = new GameModel();
    model.initLevel(config);

    assert.deepEqual(model.boardItems, [
        { instanceId: 'p1', type: 'pencil', assetId: 'pencil' },
        { instanceId: 'e1', type: 'eraser', assetId: 'eraser' },
        { instanceId: 'r1', type: 'ruler', assetId: 'ruler' },
    ]);
    assert.notEqual(model.boardItems, config.content);
    assert.notEqual(model.boardItems[0], config.content[0]);

    model.boardItems[0].instanceId = 'changed';
    model.boardItems[0].type = 'changed';
    model.boardItems.pop();

    assert.equal(config.content.length, 3);
    assert.equal(config.content[0].instanceId, 'p1');
    assert.equal(config.content[0].type, 'pencil');
});

test('点击匹配激活订单的物品：返回 order、移除棋盘物品并累加计数', () => {
    const model = new GameModel();
    model.initLevel(
        makeClosureConfig({
            orders: [{ type: 'pencil', count: 2 }],
            content: [
                { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
                { instanceId: 'p2', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
            ],
        })
    );

    const result = model.clickItem('p1');

    assert.equal(result.target, 'order');
    assert.deepEqual(result.item, { instanceId: 'p1', type: 'pencil', assetId: 'pencil' });
    assert.equal(model.orderQueue[0].collectedCount, 1);
    assert.equal(model.status, 'playing');
    assert.equal(result.status, 'playing');
    assert.deepEqual(result.completedOrderTypes, []);
    assert.deepEqual(result.consumedFromBasket, []);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['p2']
    );
});

test('点击不匹配物品进入暂存篮：返回 basket，篮空槽减少', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());

    const result = model.clickItem('r1');

    assert.equal(result.target, 'basket');
    assert.equal(result.status, 'playing');
    assert.deepEqual(result.item, { instanceId: 'r1', type: 'ruler', assetId: 'ruler' });
    assert.deepEqual(model.basketItems, [{ instanceId: 'r1', type: 'ruler', assetId: 'ruler' }]);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
    assert.deepEqual(result.completedOrderTypes, []);
    assert.deepEqual(result.consumedFromBasket, []);
    assert.equal(model.boardItems.some((item) => item.instanceId === 'r1'), false);
});

test('篮满后点击不匹配物品判负，物品仍从棋盘移除，之后任何点击不再改数据', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());

    assert.equal(model.clickItem('r1').target, 'basket');
    const failResult = model.clickItem('e1');

    assert.equal(failResult.target, 'none');
    assert.equal(failResult.status, 'fail');
    assert.deepEqual(failResult.item, { instanceId: 'e1', type: 'eraser', assetId: 'eraser' });
    assert.deepEqual(failResult.completedOrderTypes, []);
    assert.deepEqual(failResult.consumedFromBasket, []);
    assert.equal(model.status, 'fail');
    assert.deepEqual(model.basketItems, [{ instanceId: 'r1', type: 'ruler', assetId: 'ruler' }]);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['p1']
    );

    const snapshot = JSON.parse(
        JSON.stringify({
            boardItems: model.boardItems,
            basketItems: model.basketItems,
            orderQueue: model.orderQueue,
            currentOrder: model.currentOrder,
            status: model.status,
        })
    );

    const afterFail = model.clickItem('p1');
    assert.equal(afterFail.target, 'none');
    assert.equal(afterFail.item, null);
    assert.equal(afterFail.status, 'fail');
    assert.deepEqual(afterFail.completedOrderTypes, []);
    assert.deepEqual(afterFail.consumedFromBasket, []);
    assert.deepEqual(
        JSON.parse(
            JSON.stringify({
                boardItems: model.boardItems,
                basketItems: model.basketItems,
                orderQueue: model.orderQueue,
                currentOrder: model.currentOrder,
                status: model.status,
            })
        ),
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
                { type: 'pencil', count: 1 },
                { type: 'eraser', count: 1 },
            ],
            content: [
                { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
                { instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: 0, y: 0 },
            ],
        })
    );

    const first = model.clickItem('p1');
    assert.equal(first.target, 'order');
    assert.deepEqual(first.completedOrderTypes, ['pencil']);
    assert.equal(first.status, 'playing');
    assert.deepEqual(
        model.orderQueue.map((order) => order.type),
        ['eraser']
    );
    assert.equal(model.currentOrder, model.orderQueue[0]);
    assert.equal(model.currentOrder?.type, 'eraser');
    assert.equal(model.status, 'playing');

    const second = model.clickItem('e1');
    assert.equal(second.target, 'order');
    assert.deepEqual(second.completedOrderTypes, ['eraser']);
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
                { type: 'pencil', count: 1 },
                { type: 'eraser', count: 1 },
                { type: 'ruler', count: 1 },
            ],
        })
    );

    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['pencil', 'eraser']
    );

    const eraserResult = model.clickItem('e1');
    assert.equal(eraserResult.target, 'order');
    assert.deepEqual(eraserResult.completedOrderTypes, ['eraser']);
    assert.equal(eraserResult.status, 'playing');
    assert.deepEqual(
        model.orderQueue.map((order) => order.type),
        ['pencil', 'ruler']
    );
    assert.equal(model.currentOrder?.type, 'pencil');
    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['pencil', 'ruler']
    );

    const pencilResult = model.clickItem('p1');
    assert.deepEqual(pencilResult.completedOrderTypes, ['pencil']);
    assert.equal(pencilResult.status, 'playing');
    assert.deepEqual(
        model.orderQueue.map((order) => order.type),
        ['ruler']
    );
    assert.equal(model.currentOrder?.type, 'ruler');
    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['ruler']
    );
});

test('新订单补位自动抵扣篮子物品并连续完成直至胜利', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());

    assert.equal(model.clickItem('e1').target, 'basket');
    assert.deepEqual(model.basketItems, [{ instanceId: 'e1', type: 'eraser', assetId: 'eraser' }]);

    const result = model.clickItem('p1');

    assert.equal(result.target, 'order');
    assert.deepEqual(result.completedOrderTypes, ['pencil', 'eraser']);
    assert.deepEqual(result.consumedFromBasket, [{ instanceId: 'e1', type: 'eraser', assetId: 'eraser' }]);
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
                { type: 'pencil', count: 1 },
                { type: 'eraser', count: 1 },
                { type: 'ruler', count: 1 },
            ],
            content: [
                { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
                { instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: 0, y: 0 },
                { instanceId: 'r1', type: 'ruler', assetId: 'ruler', x: 0, y: 0 },
            ],
        })
    );

    assert.equal(model.clickItem('e1').target, 'basket');
    assert.equal(model.clickItem('r1').target, 'basket');
    assert.deepEqual(
        model.basketItems.map((item) => item.instanceId),
        ['e1', 'r1']
    );

    const result = model.clickItem('p1');

    assert.equal(result.target, 'order');
    assert.deepEqual(result.completedOrderTypes, ['pencil', 'eraser', 'ruler']);
    assert.deepEqual(result.consumedFromBasket, [
        { instanceId: 'e1', type: 'eraser', assetId: 'eraser' },
        { instanceId: 'r1', type: 'ruler', assetId: 'ruler' },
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
            orders: [{ type: 'pencil', count: 1 }],
            content: [
                { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
                { instanceId: 'r1', type: 'ruler', assetId: 'ruler', x: 0, y: 0 },
            ],
        })
    );

    const result = model.clickItem('r1');

    assert.equal(result.target, 'none');
    assert.equal(result.status, 'fail');
    assert.deepEqual(result.item, { instanceId: 'r1', type: 'ruler', assetId: 'ruler' });
    assert.equal(model.status, 'fail');
    assert.deepEqual(model.basketItems, []);
    assert.equal(model.getEmptyBasketSlotCount(), 0);
    assert.equal(model.orderQueue[0].collectedCount, 0);
    assert.deepEqual(
        model.boardItems.map((item) => item.instanceId),
        ['p1']
    );
});

test('win 后任何点击返回 item 为 null 且不再改数据', () => {
    const model = new GameModel();
    model.initLevel(makeClosureConfig());
    model.clickItem('e1');
    model.clickItem('p1');
    assert.equal(model.status, 'win');

    const snapshot = JSON.stringify({
        boardItems: model.boardItems,
        basketItems: model.basketItems,
        orderQueue: model.orderQueue,
        currentOrder: model.currentOrder,
        status: model.status,
    });

    const result = model.clickItem('r1');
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
                { type: 'pencil', count: 1 },
                { type: 'eraser', count: 1 },
            ],
            content: [
                { instanceId: 'p1', type: 'pencil', assetId: 'pencil', x: 0, y: 0 },
                { instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: 0, y: 0 },
            ],
        })
    );

    assert.deepEqual(
        model.getActiveOrders().map((order) => order.type),
        ['pencil', 'eraser']
    );

    model.clickItem('p1');
    model.clickItem('e1');
    assert.equal(model.status, 'win');
    assert.deepEqual(model.getActiveOrders(), []);

    const zeroSlotModel = new GameModel();
    zeroSlotModel.initLevel(
        makeClosureConfig({
            activeOrderSlots: 0,
            orders: [
                { type: 'pencil', count: 1 },
                { type: 'eraser', count: 1 },
            ],
        })
    );
    assert.deepEqual(
        zeroSlotModel.getActiveOrders().map((order) => order.type),
        ['pencil']
    );
});
