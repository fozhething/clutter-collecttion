/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { FailPopup } from '../assets/scripts/popups/FailPopup';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

let originalShowAd: typeof PlatformManager.instance.showRewardedVideoAd;

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
    (GameLayer as any).current = null;
    originalShowAd = PlatformManager.instance.showRewardedVideoAd.bind(PlatformManager.instance);
});

afterEach(() => {
    PlatformManager.instance.showRewardedVideoAd = originalShowAd;
    (GameLayer as any).current = null;
});

function createFailPopup(): { root: any; comp: FailPopup } {
    const root = makeNodeTree('FailPopup', {
        children: {
            imgBg: {
                children: {
                    ndEnergyAct: {},
                    ndBtn: { children: { btnExtra: {}, btnRestart: {} } },
                    btnExit: {},
                },
            },
        },
    });
    const comp = root.addComponent(FailPopup) as FailPopup;
    comp.uiId = UIID.FailPopup;
    return { root, comp };
}

function stubLayer(): {
    opened: Array<{ id: UIID; params: any }>;
    closed: UIID[];
    toasts: string[];
    restore: () => void;
} {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const toasts: string[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    const originalToast = lm.toast.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    return {
        opened,
        closed,
        toasts,
        restore: () => {
            lm.open = originalOpen;
            lm.close = originalClose;
            lm.toast = originalToast;
        },
    };
}

test('onAdded 隐藏 imgBg/ndEnergyAct 并绑定按钮', () => {
    const { root, comp } = createFailPopup();
    comp.onAdded();
    assert.equal(root.getChildByPath('imgBg/ndEnergyAct')!.active, false);
});

test('onClickRevive 广告成功：调用当前玩法 reviveFromFail 并关闭弹窗', async () => {
    let revived = 0;
    (GameLayer as any).current = {
        reviveFromFail: () => {
            revived++;
            return true;
        },
    };
    PlatformManager.instance.showRewardedVideoAd = (async () => true) as any;
    const stub = stubLayer();
    try {
        const { comp } = createFailPopup();
        comp.onAdded();
        await comp.onClickRevive();
        assert.equal(revived, 1);
        assert.deepEqual(stub.closed, [UIID.FailPopup]);
        assert.deepEqual(stub.toasts, []);
    } finally {
        stub.restore();
    }
});

test('onClickRevive 广告失败：toast 提示且不关闭弹窗、不复活', async () => {
    let revived = 0;
    (GameLayer as any).current = {
        reviveFromFail: () => {
            revived++;
            return true;
        },
    };
    PlatformManager.instance.showRewardedVideoAd = (async () => false) as any;
    const stub = stubLayer();
    try {
        const { comp } = createFailPopup();
        comp.onAdded();
        await comp.onClickRevive();
        assert.equal(revived, 0);
        assert.deepEqual(stub.closed, []);
        assert.deepEqual(stub.toasts, ['广告未完整观看，无法复活']);
    } finally {
        stub.restore();
    }
});

test('onClickRestart 关闭弹窗并派发 LEVEL_RESTART', () => {
    const stub = stubLayer();
    let restartEvents = 0;
    const onRestart = () => {
        restartEvents++;
    };
    EventManager.instance.on(GameEvent.LEVEL_RESTART, onRestart);
    try {
        const { comp } = createFailPopup();
        comp.onAdded();
        comp.onClickRestart();
        assert.deepEqual(stub.closed, [UIID.FailPopup]);
        assert.equal(restartEvents, 1);
    } finally {
        EventManager.instance.off(GameEvent.LEVEL_RESTART, onRestart);
        stub.restore();
    }
});

test('onClickHome 关闭弹窗与玩法页并打开 HomeLayer', () => {
    const stub = stubLayer();
    try {
        const { comp } = createFailPopup();
        comp.onAdded();
        comp.onClickHome();
        assert.deepEqual(stub.closed, [UIID.FailPopup, UIID.GameLayer]);
        assert.deepEqual(stub.opened, [{ id: UIID.HomeLayer, params: undefined }]);
    } finally {
        stub.restore();
    }
});
