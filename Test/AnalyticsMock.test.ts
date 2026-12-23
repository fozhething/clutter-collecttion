/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AnalyticsMock } from '../assets/scripts/platform/AnalyticsMock';

let logs: string[] = [];
let originalLog: typeof console.log;

beforeEach(() => {
    logs = [];
    originalLog = console.log;
    console.log = (...args: any[]) =>
        logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
    AnalyticsMock.enabled = true;
});

afterEach(() => {
    console.log = originalLog;
    AnalyticsMock.enabled = true;
});

test('track 输出 [Analytics:Mock] 事件名与属性', () => {
    AnalyticsMock.track('custom_event', { a: 1 });
    assert.equal(logs.length, 1);
    assert.ok(logs[0].includes('[Analytics:Mock] custom_event'));
    assert.ok(logs[0].includes('"a":1'));
});

test('trackStartLevel / trackFinishLevel / trackAdClick 输出对应事件与属性', () => {
    AnalyticsMock.trackStartLevel(3);
    AnalyticsMock.trackFinishLevel(3, true, 2, 45);
    AnalyticsMock.trackAdClick('x', true);

    assert.equal(logs.length, 3);
    assert.ok(logs[0].includes('[Analytics:Mock] level_start'));
    assert.ok(logs[0].includes('"level":3'));

    assert.ok(logs[1].includes('[Analytics:Mock] level_finish'));
    assert.ok(logs[1].includes('"level":3'));
    assert.ok(logs[1].includes('"win":true'));
    assert.ok(logs[1].includes('"stars":2'));
    assert.ok(logs[1].includes('"costSec":45'));

    assert.ok(logs[2].includes('[Analytics:Mock] ad_reward'));
    assert.ok(logs[2].includes('"scene":"x"'));
    assert.ok(logs[2].includes('"success":true'));
});

test('enabled = false 时不输出任何日志', () => {
    AnalyticsMock.enabled = false;
    AnalyticsMock.track('ignored', { a: 1 });
    AnalyticsMock.trackStartLevel(1);
    AnalyticsMock.trackFinishLevel(1, false, 0, 10);
    AnalyticsMock.trackAdClick('level_revive', false);
    assert.equal(logs.length, 0);
});
