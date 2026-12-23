/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { JsonAsset } from 'cc';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import {
    bundleCalls,
    installDefaultBundleLoader,
    readLevelJson,
    resetMock,
} from './helpers';

beforeEach(() => {
    resetMock();
});

test('loadAll 从 config Bundle 依次加载四份总表，重复调用不会重复请求', async () => {
    installDefaultBundleLoader();

    await ConfigLoader.loadAll();

    const calls = bundleCalls().filter((call) => call.bundle === 'config');
    assert.deepEqual(
        calls.map((call) => call.path),
        ['json/levelconfig', 'json/itemtype', 'json/itemeffect', 'json/albumphoto']
    );
    assert.ok(calls.every((call) => call.type === JsonAsset));
    assert.equal(ConfigLoader.itemEffects.length > 0, true);
    assert.equal(ConfigLoader.albumPhotos.length > 0, true);

    const requestCount = bundleCalls().length;
    await ConfigLoader.loadAll();
    assert.equal(bundleCalls().length, requestCount);

    assert.deepEqual(ConfigLoader.getLevelSummary(1), {
        level: 1,
        name: '我的书房',
        theme: 1,
        bg: 1,
        end: null,
    });
    assert.equal(ConfigLoader.getLevelSummary(9999), undefined);
    expectDefaultOrderSlots();
});

function expectDefaultOrderSlots(): void {
    assert.equal(ConfigLoader.DEFAULT_ORDER_SLOTS, 2);
    assert.equal(ConfigLoader.DEFAULT_BASKET_SLOTS, 5);
}

test('loadLevel(1) 正确归一化真实第 1 关配置', async () => {
    installDefaultBundleLoader();

    const config = await ConfigLoader.loadLevel(1);

    assert.equal(config.levelId, 1);
    assert.equal(config.levelName, '我的书房');
    assert.equal(config.theme, 1);
    assert.equal(config.bg, '1');
    assert.equal(config.bgPosX, 0);
    assert.equal(config.activeOrderSlots, 2);
    assert.equal(config.basketCapacity, 5);
    assert.deepEqual(
        config.orders.map((order) => ({ type: order.type, count: order.count })),
        [
            { type: '422', count: 5 },
            { type: '376', count: 5 },
            { type: '100', count: 5 },
            { type: '102', count: 6 },
            { type: '103', count: 4 },
        ]
    );
    assert.ok(config.orders.every((order) => typeof order.type === 'string'));
    assert.equal(config.content.length, 25);
    assert.ok(bundleCalls().some((call) => call.bundle === 'config' && call.path === 'json/level/level_1'));
});

test('内容映射规则：instanceId/type/assetId 与重复素材独立实例', async () => {
    installDefaultBundleLoader();

    const config = await ConfigLoader.loadLevel(1);

    assert.deepEqual(config.content[0], {
        instanceId: '103-2#0',
        type: '103',
        assetId: '103-2',
        x: -122,
        y: -498,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
    });
    assert.equal(config.content[6].instanceId, '100-3#6');
    assert.equal(config.content[7].instanceId, '100-3#7');
    assert.equal(config.content[6].assetId, '100-3');
    assert.equal(config.content[7].assetId, '100-3');
    assert.equal(config.content[6].type, '100');
    assert.equal(config.content[7].type, '100');
    assert.notEqual(config.content[6].instanceId, config.content[7].instanceId);
    assert.equal(new Set(config.content.map((item) => item.instanceId)).size, 25);
});

test('loadLevel(2) 正确归一化，且同类型物品数量满足全部订单', async () => {
    installDefaultBundleLoader();

    const config = await ConfigLoader.loadLevel(2);

    assert.equal(config.levelId, 2);
    assert.equal(config.levelName, '谁的房间');
    assert.equal(config.theme, 1);
    assert.equal(config.bg, '2');
    assert.equal(config.orders.length, 8);
    assert.equal(config.content.length, 39);

    const counts: Record<string, number> = {};
    for (const item of config.content) {
        counts[item.type] = (counts[item.type] || 0) + 1;
    }
    for (const order of config.orders) {
        assert.ok(
            (counts[order.type] || 0) >= order.count,
            `分类 ${order.type} 的场景数量应满足订单 ${order.count}`
        );
    }
});

test('每次 loadLevel 返回独立对象，修改返回值不影响后续调用', async () => {
    installDefaultBundleLoader();

    const first = await ConfigLoader.loadLevel(1);
    const snapshot = JSON.parse(JSON.stringify(first));
    first.levelName = '被改写';
    first.orders[0].count = 999;
    first.orders.push({ type: '999', count: 1 });
    first.content[0].x = 12345;
    first.content[0].instanceId = 'changed';
    first.content.pop();

    const second = await ConfigLoader.loadLevel(1);
    assert.deepEqual(second, snapshot);
    assert.notEqual(second, first);
    assert.notEqual(second.orders[0], first.orders[0]);
    assert.notEqual(second.content[0], first.content[0]);
});

test('loadLevel(99) 在关卡文件缺失时 reject 并带 levelId 与路径', async () => {
    installDefaultBundleLoader({ omitLevelFiles: [99] });

    await assert.rejects(ConfigLoader.loadLevel(99), (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /levelId=99/);
        assert.match(err.message, /config:json\/level\/level_99/);
        return true;
    });
});

test('loadLevel 在关卡编号不在 levelconfig 中时 reject 并带 levelId 与路径', async () => {
    installDefaultBundleLoader();

    await assert.rejects(ConfigLoader.loadLevel(9999), (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /找不到关卡配置/);
        assert.match(err.message, /levelId=9999/);
        assert.match(err.message, /config:json\/level\/level_9999/);
        return true;
    });
});

test('配置 JSON 缺少 order/content 或为空时按格式错误 reject 并带 levelId 与路径', async () => {
    for (const [levelId, json] of [
        [1, { levelName: '缺 order', content: [] }],
        [2, { levelName: '缺 content', order: [] }],
        [3, null],
    ] as Array<[number, any]>) {
        installDefaultBundleLoader({ customLevels: { [levelId]: json } });

        await assert.rejects(ConfigLoader.loadLevel(levelId), (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.match(err.message, /关卡配置格式无效/);
            assert.match(err.message, new RegExp(`levelId=${levelId}`));
            assert.match(err.message, new RegExp(`config:json/level/level_${levelId}`));
            return true;
        });
    }
});

test('getItemTypeName 从 itemtype.json 取中文名，未登记类型回退', async () => {
    installDefaultBundleLoader();
    await ConfigLoader.loadAll();

    assert.equal(ConfigLoader.getItemTypeName('422'), '杂志');
    assert.equal(ConfigLoader.getItemTypeName(100), '零食');
    assert.equal(ConfigLoader.getItemTypeName('103'), '衣物');
    assert.equal(ConfigLoader.getItemTypeName(99999), '物品#99999');
    assert.equal(ConfigLoader.getItemTypeName('nope'), '物品#nope');

    // 配置数据来自真实 itemtype.json
    const items = readLevelJson(1);
    assert.ok(Array.isArray(items.content));
});

test('getItemType 返回分类配置副本，getItemEffect 返回物品素材对应效果编号', async () => {
    installDefaultBundleLoader();
    await ConfigLoader.loadAll();

    const type = ConfigLoader.getItemType('422');
    assert.ok(type);
    assert.equal(type!.type, 422);
    assert.equal(type!.name, '杂志');
    assert.ok(type!.icon);
    type!.name = '被改写';
    assert.equal(ConfigLoader.getItemType(422)!.name, '杂志');
    assert.equal(ConfigLoader.getItemType(99999), undefined);
    assert.equal(ConfigLoader.getItemType('nope'), undefined);

    assert.ok(ConfigLoader.itemEffects.length > 0);
    const firstEffect = ConfigLoader.itemEffects[0];
    assert.equal(ConfigLoader.getItemEffect(firstEffect.id), firstEffect.effect);
    assert.equal(ConfigLoader.getItemEffect('no-such-item-id'), undefined);
});
