/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Label, Node, Slider, Sprite } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { StorageManager } from '../assets/scripts/core/StorageManager';
import { UserData } from '../assets/scripts/core/UserData';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { SetPopup } from '../assets/scripts/popups/SetPopup';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    (GameLayer as any).current = null;
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
});

afterEach(() => {
    (GameLayer as any).current = null;
});

function makePanelSpec(inGame: boolean): any {
    const children: any = {
        ndEnergyAct: {},
        labVersion: { label: '' },
        labUserID: { label: '' },
        btnClose: {},
        ndVibrate: { children: { btnVibrate: { children: { imgOpen: {}, imgClose: {} } } } },
        ndMusic: { children: { sliderMusic: { slider: true, children: { Fill: { sprite: true } } } } },
        ndEffect: { children: { sliderEffect: { slider: true, children: { Fill: { sprite: true } } } } },
    };
    if (inGame) {
        children.btnHome = {};
        children.btnContinue = {};
        children.btnRestart = {};
    }
    return { children };
}

function createSetPopup(): { root: Node; comp: SetPopup } {
    const root = makeNodeTree('SetPopup', {
        children: {
            ndGame: makePanelSpec(true),
            ndCommon: makePanelSpec(false),
        },
    });
    const comp = root.addComponent(SetPopup) as SetPopup;
    comp.uiId = UIID.SetPopup;
    return { root, comp };
}

function stubLayer(): {
    opened: Array<{ id: UIID; params: any }>;
    closed: UIID[];
    restore: () => void;
} {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    return {
        opened,
        closed,
        restore: () => {
            lm.open = originalOpen;
            lm.close = originalClose;
        },
    };
}

test('onAdded 按 inGame 切换 ndGame/ndCommon 面板、隐藏能量入口并显示版本与用户 ID', () => {
    const { root, comp } = createSetPopup();
    comp.onAdded({ inGame: true });
    assert.equal(root.getChildByName('ndGame')!.active, true);
    assert.equal(root.getChildByName('ndCommon')!.active, false);
    assert.equal(root.getChildByPath('ndGame/ndEnergyAct')!.active, false);
    assert.equal(root.getChildByPath('ndGame/labVersion')!.getComponent(Label)!.string, '0.2.23');
    assert.equal(root.getChildByPath('ndGame/labUserID')!.getComponent(Label)!.string, 'ID: offline');

    const slider = root.getChildByPath('ndGame/ndMusic/sliderMusic')!.getComponent(Slider)!;
    const fill = root.getChildByPath('ndGame/ndMusic/sliderMusic/Fill')!.getComponent(Sprite)!;
    assert.equal(slider.progress, 1);
    assert.ok(Math.abs(fill.fillRange - (0.13 + 0.74)) < 1e-9);

    const { root: root2, comp: comp2 } = createSetPopup();
    comp2.onAdded({ inGame: false });
    assert.equal(root2.getChildByName('ndGame')!.active, false);
    assert.equal(root2.getChildByName('ndCommon')!.active, true);
    assert.equal(root2.getChildByPath('ndCommon/ndEnergyAct')!.active, false);
    assert.equal(root2.getChildByPath('ndGame/ndEnergyAct')!.active, true);
    const slider2 = root2.getChildByPath('ndCommon/ndMusic/sliderMusic')!.getComponent(Slider)!;
    const fill2 = root2.getChildByPath('ndCommon/ndMusic/sliderMusic/Fill')!.getComponent(Sprite)!;
    assert.equal(slider2.progress, 1);
    assert.ok(Math.abs(fill2.fillRange - (0.13 + 0.74)) < 1e-9);
});

test('onToggleVibrate 取反并写入存档，开启时触发震动，切换 imgOpen/imgClose', () => {
    let vibrateCalls = 0;
    const originalVibrate = AudioManager.instance.vibrateShort.bind(AudioManager.instance);
    AudioManager.instance.vibrateShort = () => {
        vibrateCalls++;
    };
    try {
        const { root, comp } = createSetPopup();
        comp.onAdded({ inGame: false });
        const openNode = root.getChildByPath('ndCommon/ndVibrate/btnVibrate/imgOpen')!;
        const closeNode = root.getChildByPath('ndCommon/ndVibrate/btnVibrate/imgClose')!;
        assert.equal(openNode.active, true);
        assert.equal(closeNode.active, false);

        comp.onToggleVibrate();
        assert.equal(UserData.instance.data.settings.vibrate, false);
        assert.equal(openNode.active, false);
        assert.equal(closeNode.active, true);
        assert.equal(vibrateCalls, 0);
        assert.equal(StorageManager.getItem<any>('user_save_v1', {}).settings.vibrate, false);

        comp.onToggleVibrate();
        assert.equal(UserData.instance.data.settings.vibrate, true);
        assert.equal(openNode.active, true);
        assert.equal(closeNode.active, false);
        assert.equal(vibrateCalls, 1);
    } finally {
        AudioManager.instance.vibrateShort = originalVibrate;
    }
});

test('音乐/音效滑条 slide 更新设置、布尔开关与 Fill.fillRange', () => {
    const { root, comp } = createSetPopup();
    comp.onAdded({ inGame: false });

    const musicNode = root.getChildByPath('ndCommon/ndMusic/sliderMusic')!;
    const musicSlider = musicNode.getComponent(Slider)!;
    const musicFill = musicNode.getChildByName('Fill')!.getComponent(Sprite)!;
    musicSlider.progress = 0.5;
    musicNode.emit('slide');
    assert.equal(UserData.instance.data.settings.musicVolume, 0.5);
    assert.equal(UserData.instance.data.settings.music, true);
    assert.ok(Math.abs(musicFill.fillRange - (0.13 + 0.74 * 0.5)) < 1e-9);

    musicSlider.progress = 0;
    musicNode.emit('slide');
    assert.equal(UserData.instance.data.settings.musicVolume, 0);
    assert.equal(UserData.instance.data.settings.music, false);
    assert.equal(musicFill.fillRange, 0);

    const effectNode = root.getChildByPath('ndCommon/ndEffect/sliderEffect')!;
    const effectSlider = effectNode.getComponent(Slider)!;
    const effectFill = effectNode.getChildByName('Fill')!.getComponent(Sprite)!;
    effectSlider.progress = 0.25;
    effectNode.emit('slide');
    assert.equal(UserData.instance.data.settings.effectVolume, 0.25);
    assert.equal(UserData.instance.data.settings.effect, true);
    assert.ok(Math.abs(effectFill.fillRange - (0.13 + 0.74 * 0.25)) < 1e-9);

    effectSlider.progress = 0;
    effectNode.emit('slide');
    assert.equal(UserData.instance.data.settings.effectVolume, 0);
    assert.equal(UserData.instance.data.settings.effect, false);
    assert.equal(effectFill.fillRange, 0);
});

test('onClickClose 解除暂停并关闭弹窗', () => {
    const paused: boolean[] = [];
    (GameLayer as any).current = { setPaused: (v: boolean) => paused.push(v) };
    const stub = stubLayer();
    try {
        const { comp } = createSetPopup();
        comp.onAdded({ inGame: true });
        comp.onClickClose();
        assert.deepEqual(paused, [false]);
        assert.deepEqual(stub.closed, [UIID.SetPopup]);
    } finally {
        stub.restore();
    }
});

test('onClickRestart：体力不足打开加体力弹窗不重开；充足则解除暂停、关闭并派发 LEVEL_RESTART', () => {
    const paused: boolean[] = [];
    (GameLayer as any).current = { setPaused: (v: boolean) => paused.push(v) };
    const stub = stubLayer();
    let restartEvents = 0;
    const onRestart = () => {
        restartEvents++;
    };
    EventManager.instance.on(GameEvent.LEVEL_RESTART, onRestart);
    try {
        const { comp } = createSetPopup();
        comp.onAdded({ inGame: true });
        UserData.instance.data.energy = 0;
        comp.onClickRestart();
        assert.deepEqual(stub.opened, [{ id: UIID.AddEnergyPopup, params: undefined }]);
        assert.deepEqual(stub.closed, []);
        assert.deepEqual(paused, []);
        assert.equal(restartEvents, 0);

        UserData.instance.data.energy = 5;
        comp.onClickRestart();
        assert.equal(UserData.instance.data.energy, 4);
        assert.deepEqual(paused, [false]);
        assert.deepEqual(stub.closed, [UIID.SetPopup]);
        assert.equal(restartEvents, 1);
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_RESTART, onRestart);
        stub.restore();
    }
});

test('onClickBackHome 解除暂停、关闭弹窗与玩法页并打开 HomeLayer', () => {
    const paused: boolean[] = [];
    (GameLayer as any).current = { setPaused: (v: boolean) => paused.push(v) };
    const stub = stubLayer();
    try {
        const { comp } = createSetPopup();
        comp.onAdded({ inGame: true });
        comp.onClickBackHome();
        assert.deepEqual(paused, [false]);
        assert.deepEqual(stub.closed, [UIID.SetPopup, UIID.GameLayer]);
        assert.deepEqual(stub.opened, [{ id: UIID.HomeLayer, params: undefined }]);
    } finally {
        stub.restore();
    }
});
