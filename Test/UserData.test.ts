/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { StorageManager } from '../assets/scripts/core/StorageManager';
import { UserData } from '../assets/scripts/core/UserData';
import { resetMock } from './helpers';

const UserDataTestTarget = {};

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    EventManager.instance.targetOff(UserDataTestTarget);
});

afterEach(() => {
    EventManager.instance.targetOff(UserDataTestTarget);
});

test('UserData 默认数据：存档字段、关卡、体力与设置默认值', () => {
    const data = UserData.instance.data;
    assert.equal(data.energy, 5);
    assert.equal(data.maxEnergy, 5);
    assert.equal(data.currentLevel, 1);
    assert.equal(data.maxUnlockedLevel, 1);
    assert.equal(data.lastEnergyRecoverTime, 0);
    assert.deepEqual(data.levelStars, {});
    assert.deepEqual(data.levelBestTimes, {});
    assert.deepEqual(data.unlockedPhotos, []);
    assert.equal(data.guideCompleted, false);
    assert.equal(data.level2TipShown, false);
    assert.deepEqual(data.settings, {
        music: true,
        effect: true,
        vibrate: true,
        musicVolume: 1,
        effectVolume: 1,
    });
    assert.equal(UserData.ENERGY_RECOVER_SECONDS, 300);
});

test('consumeEnergy 扣减并派发 ENERGY_CHANGED、写入本地存档；体力不足返回 false 不扣减', () => {
    const ud = UserData.instance;
    let events = 0;
    const onEnergy = () => {
        events++;
    };
    EventManager.instance.on(GameEvent.ENERGY_CHANGED, onEnergy, UserDataTestTarget);

    assert.equal(ud.consumeEnergy(1), true);
    assert.equal(ud.data.energy, 4);
    assert.equal(events, 1);
    assert.ok(ud.data.lastEnergyRecoverTime > 0);
    const saved = StorageManager.getItem<any>('user_save_v1', {});
    assert.equal(saved.energy, 4);

    ud.data.energy = 0;
    assert.equal(ud.consumeEnergy(1), false);
    assert.equal(ud.data.energy, 0);
    assert.equal(events, 1);

    ud.data.energy = 1;
    assert.equal(ud.consumeEnergy(3), false);
    assert.equal(ud.data.energy, 1);
    assert.equal(events, 1);
});

test('体力恢复：满体力刷新时间戳；未满每 300 秒恢复 1 点并保存和派发事件', () => {
    const ud = UserData.instance;
    const now = 1_700_000_000_000;
    const originalNow = Date.now;
    Date.now = () => now;
    try {
        ud.data.energy = 5;
        ud.data.lastEnergyRecoverTime = 0;
        ud.refreshEnergyRecovery();
        assert.equal(ud.data.lastEnergyRecoverTime, now / 1000);
        assert.equal(ud.data.energy, 5);

        ud.data.energy = 2;
        ud.data.lastEnergyRecoverTime = now / 1000 - 650;
        let energyEvents = 0;
        const onEnergy = () => {
            energyEvents++;
        };
        EventManager.instance.on(GameEvent.ENERGY_CHANGED, onEnergy, UserDataTestTarget);

        ud.refreshEnergyRecovery();
        assert.equal(ud.data.energy, 4);
        assert.equal(ud.data.lastEnergyRecoverTime, now / 1000 - 650 + 600);
        assert.equal(energyEvents, 1);
        assert.equal(StorageManager.getItem<any>('user_save_v1', {}).energy, 4);

        // 超出上限时封顶并刷新时间戳
        ud.data.energy = 4;
        ud.data.lastEnergyRecoverTime = now / 1000 - 1000;
        ud.refreshEnergyRecovery();
        assert.equal(ud.data.energy, 5);
        assert.equal(ud.data.lastEnergyRecoverTime, now / 1000);
        assert.equal(energyEvents, 2);
    } finally {
        Date.now = originalNow;
    }
});

test('addEnergy 上限为 maxEnergy + 10，并保存和派发事件', () => {
    const ud = UserData.instance;
    let events = 0;
    EventManager.instance.on(GameEvent.ENERGY_CHANGED, () => events++, UserDataTestTarget);

    ud.data.energy = 2;
    ud.addEnergy(2);
    assert.equal(ud.data.energy, 4);
    assert.equal(events, 1);

    ud.addEnergy(100);
    assert.equal(ud.data.energy, 15);
    assert.equal(events, 2);
});

test('recordLevelWin：星级取最大、最佳用时取最小、解锁下一关并派发事件与保存', () => {
    const ud = UserData.instance;
    const calls: any[] = [];
    EventManager.instance.on(GameEvent.LEVEL_PROGRESS_CHANGED, (...args: any[]) => calls.push(args), UserDataTestTarget);

    ud.recordLevelWin(1, 2, 100);
    assert.equal(ud.data.levelStars[1], 2);
    assert.equal(ud.data.levelBestTimes[1], 100);
    assert.equal(ud.data.maxUnlockedLevel, 2);
    assert.equal(ud.data.currentLevel, 2);
    assert.deepEqual(calls[0], [1, 2]);

    ud.recordLevelWin(1, 3, 120);
    assert.equal(ud.data.levelStars[1], 3);
    assert.equal(ud.data.levelBestTimes[1], 100);
    assert.equal(ud.data.currentLevel, 2);

    ud.recordLevelWin(1, 1, 80);
    assert.equal(ud.data.levelStars[1], 3);
    assert.equal(ud.data.levelBestTimes[1], 80);

    ud.recordLevelWin(3, 2, 0);
    assert.equal(ud.data.maxUnlockedLevel, 4);
    assert.equal(ud.data.currentLevel, 4);
    assert.equal(ud.data.levelStars[3], 2);
    assert.equal(ud.data.levelBestTimes[3], undefined);

    const saved = StorageManager.getItem<any>('user_save_v1', {});
    assert.equal(saved.currentLevel, 4);
    assert.equal(saved.maxUnlockedLevel, 4);
    assert.equal(saved.levelStars[1], 3);
    assert.equal(saved.levelStars[3], 2);
    assert.equal(calls.length, 4);
});

test('unlockPhoto 首次返回 true、重复返回 false 并派发 ALBUM_PHOTO_UNLOCKED；getTotalStars 累加', () => {
    const ud = UserData.instance;
    const photos: string[] = [];
    EventManager.instance.on(GameEvent.ALBUM_PHOTO_UNLOCKED, (id: string) => photos.push(id), UserDataTestTarget);

    assert.equal(ud.unlockPhoto('photo-001'), true);
    assert.equal(ud.unlockPhoto('photo-001'), false);
    assert.deepEqual(ud.data.unlockedPhotos, ['photo-001']);
    assert.deepEqual(photos, ['photo-001']);

    ud.data.levelStars = { 1: 3, 2: 2, 5: 1 };
    assert.equal(ud.getTotalStars(), 6);
});

test('updateSetting：音量同步布尔开关、震动切换、派发 SETTING_CHANGED 并保存', () => {
    const ud = UserData.instance;
    const events: any[] = [];
    EventManager.instance.on(
        GameEvent.SETTING_CHANGED,
        (...args: any[]) => events.push(args),
        UserDataTestTarget
    );

    ud.updateSetting('musicVolume', 0.5);
    assert.equal(ud.data.settings.musicVolume, 0.5);
    assert.equal(ud.data.settings.music, true);

    ud.updateSetting('musicVolume', 0);
    assert.equal(ud.data.settings.music, false);

    ud.updateSetting('effectVolume', 0);
    assert.equal(ud.data.settings.effect, false);

    ud.updateSetting('effectVolume', 0.8);
    assert.equal(ud.data.settings.effect, true);

    ud.updateSetting('vibrate', false);
    assert.equal(ud.data.settings.vibrate, false);

    assert.deepEqual(events, [
        ['musicVolume', 0.5],
        ['musicVolume', 0],
        ['effectVolume', 0],
        ['effectVolume', 0.8],
        ['vibrate', false],
    ]);
    const saved = StorageManager.getItem<any>('user_save_v1', {});
    assert.equal(saved.settings.musicVolume, 0);
    assert.equal(saved.settings.music, false);
    assert.equal(saved.settings.effectVolume, 0.8);
    assert.equal(saved.settings.vibrate, false);
});

test('reset 清空数据与本地存储；resetAll 恢复默认并写回存储', () => {
    const ud = UserData.instance;
    ud.data.energy = 2;
    ud.data.currentLevel = 7;
    ud.save();
    assert.ok(StorageManager.getItem<any>('user_save_v1', null as any));

    ud.reset();
    assert.equal(ud.data.energy, 5);
    assert.equal(ud.data.currentLevel, 1);
    assert.equal(StorageManager.getItem<any>('user_save_v1', {}).energy, undefined);

    ud.data.energy = 1;
    ud.resetAll();
    assert.equal(ud.data.energy, 5);
    assert.equal(StorageManager.getItem<any>('user_save_v1', {}).energy, 5);
});

test('跨实例持久化：存档写入后 load 能读回并与默认设置合并', () => {
    const ud = UserData.instance;
    StorageManager.setItem('user_save_v1', {
        currentLevel: 9,
        maxUnlockedLevel: 9,
        energy: 3,
        maxEnergy: 5,
        lastEnergyRecoverTime: 0,
        levelStars: { 8: 3 },
        levelBestTimes: { 8: 45 },
        unlockedPhotos: ['photo-001'],
        settings: { music: false, effectVolume: 0.4 },
    });

    ud.load();

    assert.equal(ud.data.currentLevel, 9);
    assert.equal(ud.data.energy, 3);
    assert.deepEqual(ud.data.levelStars, { 8: 3 });
    assert.deepEqual(ud.data.unlockedPhotos, ['photo-001']);
    assert.equal(ud.data.settings.music, false);
    assert.equal(ud.data.settings.effect, true);
    assert.equal(ud.data.settings.effectVolume, 0.4);
    assert.equal(ud.data.settings.musicVolume, 1);
    assert.equal(ud.data.settings.vibrate, true);
    assert.ok(ud.data.lastEnergyRecoverTime > 0);
});
