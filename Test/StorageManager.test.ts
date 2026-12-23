/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { StorageManager } from '../assets/scripts/core/StorageManager';
import { getMock, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

afterEach(() => {
    delete (globalThis as any).wx;
});

test('无 wx 环境走 sys.localStorage：对象序列化、反序列化、字符串原样、前缀与删除', () => {
    StorageManager.setItem('obj', { a: 1, b: 'x' });
    StorageManager.setItem('str', 'hello');

    const localStorage = getMock().sys.localStorage;
    assert.equal(localStorage.getItem('fkszw_offline_obj'), '{"a":1,"b":"x"}');
    assert.equal(localStorage.getItem('fkszw_offline_str'), 'hello');

    assert.deepEqual(StorageManager.getItem('obj', {}), { a: 1, b: 'x' });
    assert.equal(StorageManager.getItem('str', 'default'), 'hello');
    assert.deepEqual(StorageManager.getItem('missing', { d: 1 }), { d: 1 });
    assert.equal(StorageManager.getItem('missing', 'fallback'), 'fallback');

    StorageManager.removeItem('obj');
    assert.equal(localStorage.getItem('fkszw_offline_obj'), null);
    assert.deepEqual(StorageManager.getItem('obj', { fallback: true }), { fallback: true });
});

test('非法 JSON 或缺省值时返回默认值且不抛错', () => {
    getMock().sys.localStorage.setItem('fkszw_offline_bad', '{not-json');
    assert.deepEqual(StorageManager.getItem('bad', { ok: true }), { ok: true });
    assert.equal(StorageManager.getItem('bad', 'string-default'), '{not-json');
    assert.equal(StorageManager.getItem('none', 123), 123);
});

test('存在 wx 时优先使用 wx.setStorageSync/getStorageSync/removeStorageSync', () => {
    const store = new Map<string, any>();
    const calls: string[] = [];
    (globalThis as any).wx = {
        setStorageSync(key: string, value: any) {
            calls.push(`set:${key}`);
            store.set(key, value);
        },
        getStorageSync(key: string) {
            calls.push(`get:${key}`);
            return store.has(key) ? store.get(key) : '';
        },
        removeStorageSync(key: string) {
            calls.push(`remove:${key}`);
            store.delete(key);
        },
    };

    StorageManager.setItem('k', { n: 1 });
    assert.equal(store.get('fkszw_offline_k'), '{"n":1}');
    assert.deepEqual(StorageManager.getItem('k', {}), { n: 1 });
    StorageManager.removeItem('k');
    assert.equal(store.has('fkszw_offline_k'), false);
    assert.deepEqual(StorageManager.getItem('k', {}), {});
    assert.deepEqual(calls, ['set:fkszw_offline_k', 'get:fkszw_offline_k', 'remove:fkszw_offline_k', 'get:fkszw_offline_k']);

    // sys.localStorage 不应被写入
    assert.equal(getMock().sys.localStorage.getItem('fkszw_offline_k'), null);
});
