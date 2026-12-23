/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { UserData } from '../assets/scripts/core/UserData';

beforeEach(() => {
    UserData.instance.reset();
    EventManager.instance.targetOff(UserDataTestTarget);
});

const UserDataTestTarget = {};

afterEach(() => {
    EventManager.instance.targetOff(UserDataTestTarget);
});

test('UserData 默认数据：能量/关卡/统计与解锁相册', () => {
    const data = UserData.instance.data;
    assert.equal(data.energy, 5);
    assert.equal(data.maxEnergy, 5);
    assert.equal(data.currentLevel, 1);
    assert.equal(data.maxUnlockedLevel, 1);
    assert.deepEqual(data.levelStars, {});
    assert.deepEqual(data.levelBestTimes, {});
    assert.deepEqual(data.unlockedPhotos, []);
    assert.equal(UserData.ENERGY_RECOVER_SECONDS, 300);
});

test('consumeEnergy 本阶段恒返回 true 且不扣减，load/refresh 可安全调用', () => {
    const ud = UserData.instance;
    ud.load();
    ud.refreshEnergyRecovery();
    assert.equal(ud.consumeEnergy(1), true);
    assert.equal(ud.consumeEnergy(5), true);
    assert.equal(ud.data.energy, 5);
    assert.equal(ud.data.maxEnergy, 5);
});

test('completeLevel 推进解锁与当前关并派发 LEVEL_PROGRESS_CHANGED', () => {
    const ud = UserData.instance;
    let events = 0;
    const onProgress = () => {
        events++;
    };
    EventManager.instance.on(GameEvent.LEVEL_PROGRESS_CHANGED, onProgress, UserDataTestTarget);

    ud.completeLevel(1);
    assert.equal(ud.data.maxUnlockedLevel, 2);
    assert.equal(ud.data.currentLevel, 2);
    assert.equal(events, 1);

    ud.completeLevel(3);
    assert.equal(ud.data.maxUnlockedLevel, 4);
    assert.equal(ud.data.currentLevel, 4);
    assert.equal(events, 2);
});

test('completeLevel 上限为 315，不越界', () => {
    const ud = UserData.instance;
    ud.completeLevel(315);
    assert.equal(ud.data.maxUnlockedLevel, 315);
    assert.equal(ud.data.currentLevel, 315);

    ud.completeLevel(400);
    assert.equal(ud.data.maxUnlockedLevel, 315);
    assert.equal(ud.data.currentLevel, 315);
});

test('completeLevel 低关卡不会倒退当前关，但会推进最大解锁关', () => {
    const ud = UserData.instance;
    ud.data.currentLevel = 5;
    ud.data.maxUnlockedLevel = 5;
    ud.completeLevel(2);
    assert.equal(ud.data.maxUnlockedLevel, 5);
    assert.equal(ud.data.currentLevel, 5);
    ud.completeLevel(3);
    assert.equal(ud.data.maxUnlockedLevel, 5);
    assert.equal(ud.data.currentLevel, 5);
});
