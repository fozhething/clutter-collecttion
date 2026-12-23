/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';

test('on/emit 支持 target 与多参数，同一 callback+target 去重', () => {
    const em = new EventManager();
    const target = { name: 'ctx' };
    const calls: any[] = [];
    const cb = function (this: any, a: number, b: string) {
        calls.push([this, a, b]);
    };

    em.on('evt', cb, target);
    em.on('evt', cb, target);
    em.emit('evt', 1, 'x');

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], target);
    assert.deepEqual(calls[0].slice(1), [1, 'x']);

    // 不同 target 视为不同监听
    const other = { name: 'other' };
    em.on('evt', cb, other);
    em.emit('evt', 2, 'y');
    assert.equal(calls.length, 3);
});

test('once 只触发一次，off 精确移除，targetOff 移除目标全部监听', () => {
    const em = new EventManager();
    const target = { name: 'ctx' };
    let onceCount = 0;
    let onCount = 0;
    const onceCb = () => {
        onceCount++;
    };
    const onCb = () => {
        onCount++;
    };

    em.once('evt', onceCb, target);
    em.on('evt', onCb, target);
    em.emit('evt');
    em.emit('evt');
    assert.equal(onceCount, 1);
    assert.equal(onCount, 2);

    em.off('evt', onCb, target);
    em.emit('evt');
    assert.equal(onCount, 2);

    em.on('a', onCb, target);
    em.on('b', onCb, target);
    em.targetOff(target);
    em.emit('a');
    em.emit('b');
    assert.equal(onCount, 2);
});

test('emit 使用快照：回调内新增或移除监听不影响本轮', () => {
    const em = new EventManager();
    const calls: string[] = [];
    const late = () => {
        calls.push('late');
    };
    const second = () => {
        calls.push('second');
    };
    const first = () => {
        calls.push('first');
        em.off('evt', second);
        em.on('evt', late);
    };

    em.on('evt', first);
    em.on('evt', second);
    em.emit('evt');

    assert.deepEqual(calls, ['first', 'second']);
});

test('GameEvent 枚举保留关键事件名', () => {
    assert.equal(GameEvent.CONFIG_LOADED, 'CONFIG_LOADED');
    assert.equal(GameEvent.LEVEL_PROGRESS_CHANGED, 'LEVEL_PROGRESS_CHANGED');
    assert.equal(GameEvent.SHOW_NOTIFY, 'SHOW_NOTIFY');
    assert.equal(GameEvent.LEVEL_INIT_DONE, 'LEVEL_INIT_DONE');
    assert.equal(GameEvent.ORDER_COMPLETED, 'ORDER_COMPLETED');
});
