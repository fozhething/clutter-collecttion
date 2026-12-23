/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Node } from 'cc';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { FillBasketTipPopup } from '../assets/scripts/popups/FillBasketTipPopup';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock, waitFor } from './helpers';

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

function createPopup(): { root: Node; comp: FillBasketTipPopup } {
    const root = makeNodeTree('FillBasketTipPopup', {
        children: {
            imgBg: { children: { btnExit: {}, btnSure: {} } },
        },
    });
    const comp = root.addComponent(FillBasketTipPopup) as FillBasketTipPopup;
    comp.uiId = UIID.FillBasketTipPopup;
    return { root, comp };
}

function stubLayer(): {
    closed: UIID[];
    toasts: string[];
    restore: () => void;
} {
    const lm = LayerManager.instance;
    const closed: UIID[] = [];
    const toasts: string[] = [];
    const originalClose = lm.close.bind(lm);
    const originalToast = lm.toast.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    return {
        closed,
        toasts,
        restore: () => {
            lm.close = originalClose;
            lm.toast = originalToast;
        },
    };
}

test('点击清空暂存篮：广告成功调用 clearBasketToBoard 并关闭弹窗', async () => {
    let clearCalls = 0;
    (GameLayer as any).current = {
        clearBasketToBoard: () => {
            clearCalls++;
            return true;
        },
    };
    let adTag = '';
    PlatformManager.instance.showRewardedVideoAd = (async (tag: string) => {
        adTag = tag;
        return true;
    }) as any;
    const stub = stubLayer();
    try {
        const { root, comp } = createPopup();
        comp.onAdded();
        root.getChildByPath('imgBg/btnSure')!.emit(Node.EventType.TOUCH_END);
        await waitFor(() => clearCalls === 1 && stub.closed.length === 1, '广告成功后未清篮并关闭');
        assert.equal(adTag, 'fill_basket_clear');
        assert.equal(clearCalls, 1);
        assert.deepEqual(stub.closed, [UIID.FillBasketTipPopup]);
        assert.deepEqual(stub.toasts, []);
    } finally {
        stub.restore();
    }
});

test('点击清空暂存篮：广告失败 toast 提示且不关闭、不清篮', async () => {
    let clearCalls = 0;
    (GameLayer as any).current = {
        clearBasketToBoard: () => {
            clearCalls++;
            return true;
        },
    };
    PlatformManager.instance.showRewardedVideoAd = (async () => false) as any;
    const stub = stubLayer();
    try {
        const { root, comp } = createPopup();
        comp.onAdded();
        root.getChildByPath('imgBg/btnSure')!.emit(Node.EventType.TOUCH_END);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(clearCalls, 0);
        assert.deepEqual(stub.closed, []);
        assert.deepEqual(stub.toasts, ['广告未完整观看']);
    } finally {
        stub.restore();
    }
});

test('btnExit 关闭弹窗', () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createPopup();
        comp.onAdded();
        root.getChildByPath('imgBg/btnExit')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.closed, [UIID.FillBasketTipPopup]);
    } finally {
        stub.restore();
    }
});
