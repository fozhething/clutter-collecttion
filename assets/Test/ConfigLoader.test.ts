/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { JsonAsset } from 'cc';
import { ConfigLoader } from '../scripts/ConfigLoader';
import { getMock, installDefaultLoader, loadCalls, makeJsonAsset, readLevelJson, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

test('loadLevel(1) 按约定路径读取 levels/level_1 并返回完整配置', async () => {
    installDefaultLoader();

    const config = await ConfigLoader.loadLevel(1);

    assert.deepEqual(config, readLevelJson(1));
    assert.equal(config.levelId, 1);
    assert.equal(config.levelName, '文具桌');
    assert.equal(config.activeOrderSlots, 1);
    assert.equal(config.basketCapacity, 2);
    assert.equal(config.orders.length, 3);
    assert.equal(config.content.length, 4);

    const calls = loadCalls();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, 'levels/level_1');
    assert.equal(calls[0].type, JsonAsset);
});

test('loadLevel(2) 读取第 2 关配置（与第 1 关内容可区分）', async () => {
    installDefaultLoader();

    const config = await ConfigLoader.loadLevel(2);

    assert.deepEqual(config, readLevelJson(2));
    assert.equal(config.levelId, 2);
    assert.equal(config.levelName, '零食桌');
    assert.equal(config.activeOrderSlots, 2);
    assert.equal(config.basketCapacity, 3);
    assert.equal(config.content.length, 7);
    assert.ok(config.content.some((item) => item.scaleX !== undefined || item.angle !== undefined));
    assert.equal(loadCalls()[0].path, 'levels/level_2');
});

test('每次 loadLevel 都返回独立深拷贝，调用方修改不会污染缓存中的原始 JSON', async () => {
    const raw = readLevelJson(1);
    getMock().setLoadHandler((_path: string, _type: any, cb: any) => cb(null, makeJsonAsset(raw)));

    const first = await ConfigLoader.loadLevel(1);
    first.levelName = '被改写';
    first.orders[0].count = 999;
    first.content[0].x = 12345;
    first.content.push({ instanceId: 'ghost', type: 'pencil', assetId: 'pencil', x: 0, y: 0 });

    // 原始资源数据不受影响
    assert.equal(raw.levelName, '文具桌');
    assert.equal(raw.orders[0].count, 2);
    assert.equal(raw.content.length, 4);
    assert.equal(raw.content[0].x, -120);

    const second = await ConfigLoader.loadLevel(1);
    assert.notEqual(second, first);
    assert.deepEqual(second, readLevelJson(1));
});

test('关卡不存在时 reject 的错误包含可定位的 levelId 与路径', async () => {
    installDefaultLoader();

    await assert.rejects(ConfigLoader.loadLevel(99), (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /找不到关卡配置/);
        assert.match(err.message, /levelId=99/);
        assert.match(err.message, /resources\/levels\/level_99\.json/);
        return true;
    });
});

test('resources.load 返回空资源时按缺失处理', async () => {
    getMock().setLoadHandler((_path: string, _type: any, cb: any) => cb(null, null));

    await assert.rejects(ConfigLoader.loadLevel(7), /levelId=7/);
});

test('配置格式无效时 reject：orders 不是数组 / content 不是数组 / json 为空', async () => {
    const invalidCases: Array<{ levelId: number; json: any }> = [
        { levelId: 3, json: { levelId: 3, levelName: '坏数据', orders: {}, content: [] } },
        { levelId: 4, json: { levelId: 4, levelName: '坏数据', orders: [], content: 'oops' } },
        { levelId: 5, json: null },
        { levelId: 6, json: 'not-an-object' },
    ];

    for (const item of invalidCases) {
        getMock().setLoadHandler((_path: string, _type: any, cb: any) => cb(null, makeJsonAsset(item.json)));

        await assert.rejects(ConfigLoader.loadLevel(item.levelId), (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.match(err.message, /关卡配置格式无效/);
            assert.match(err.message, new RegExp(`levelId=${item.levelId}`));
            return true;
        });
    }
});
