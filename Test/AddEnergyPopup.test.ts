/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Label, Node } from 'cc';
import { UserData } from '../assets/scripts/core/UserData';
import { AddEnergyPopup } from '../assets/scripts/popups/AddEnergyPopup';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock, waitFor } from './helpers';

let originalShowAd: typeof PlatformManager.instance.showRewardedVideoAd;

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    originalShowAd = PlatformManager.instance.showRewardedVideoAd.bind(PlatformManager.instance);
});

afterEach(() => {
    PlatformManager.instance.showRewardedVideoAd = originalShowAd;
});

function createAddEnergy(): { root: Node; comp: AddEnergyPopup } {
    const root = makeNodeTree('AddEnergyPopup', { children: { title: { label: '' } } });
    const comp = root.addComponent(AddEnergyPopup) as AddEnergyPopup;
    comp.uiId = UIID.AddEnergyPopup;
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

test('onAdded 显示当前体力与观看提示标题', () => {
    UserData.instance.data.energy = 2;
    const { root, comp } = createAddEnergy();
    comp.onAdded();
    assert.equal(
        root.getChildByName('title')!.getComponent(Label)!.string,
        '当前体力 2/5\n点击观看激励视频补充 +2 体力'
    );
});

test('点击观看广告成功：体力 +2、toast 获得 2 点体力并关闭自身', async () => {
    let adTag = '';
    PlatformManager.instance.showRewardedVideoAd = (async (tag: string) => {
        adTag = tag;
        return true;
    }) as any;
    UserData.instance.data.energy = 2;
    const stub = stubLayer();
    try {
        const { root, comp } = createAddEnergy();
        comp.onAdded();
        root.emit(Node.EventType.TOUCH_END);
        await waitFor(() => stub.closed.length === 1 && stub.toasts.length === 1, '广告成功后未补充体力/关闭');
        assert.equal(adTag, 'add_energy');
        assert.equal(UserData.instance.data.energy, 4);
        assert.deepEqual(stub.toasts, ['获得 2 点体力！']);
        assert.deepEqual(stub.closed, [UIID.AddEnergyPopup]);
    } finally {
        stub.restore();
    }
});

test('点击观看广告失败：toast 广告未完整观看、不增加体力并关闭自身', async () => {
    PlatformManager.instance.showRewardedVideoAd = (async () => false) as any;
    UserData.instance.data.energy = 2;
    const stub = stubLayer();
    try {
        const { root, comp } = createAddEnergy();
        comp.onAdded();
        root.emit(Node.EventType.TOUCH_END);
        await waitFor(() => stub.closed.length === 1 && stub.toasts.length === 1, '广告失败后未提示/关闭');
        assert.equal(UserData.instance.data.energy, 2);
        assert.deepEqual(stub.toasts, ['广告未完整观看']);
        assert.deepEqual(stub.closed, [UIID.AddEnergyPopup]);
    } finally {
        stub.restore();
    }
});
