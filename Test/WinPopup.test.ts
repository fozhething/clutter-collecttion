/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { BlockInputEvents, Label, Node, Sprite, UITransform } from 'cc';
import { UserData } from '../assets/scripts/core/UserData';
import { WinPopup } from '../assets/scripts/popups/WinPopup';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { bundleCalls, installDefaultBundleLoader, makeNodeTree, resetMock, waitFor } from './helpers';

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    installDefaultBundleLoader();
});

function createWinPopup(): { root: Node; comp: WinPopup } {
    const root = makeNodeTree('WinPopup', {
        children: {
            imgBg: {
                children: {
                    labTime: { label: '' },
                    ndEnergyAct: {},
                    ndStar: { children: { imgStar1: {}, imgStar2: {}, imgStar3: {} } },
                    imgMapBg: {
                        size: { width: 489, height: 530 },
                        children: { imgMap: { sprite: true, size: { width: 100, height: 100 } } },
                    },
                    btnNext: {},
                    btnExit: {},
                },
            },
        },
    });
    const comp = root.addComponent(WinPopup) as WinPopup;
    comp.uiId = UIID.WinPopup;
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

test('onAdded 渲染星级/用时、隐藏 ndEnergyAct、添加遮罩并按 bg 加载房间预览', async () => {
    const { root, comp } = createWinPopup();
    comp.onAdded({ level: 1, stars: 2, elapsed: 85, bg: '3' });

    assert.equal(root.getChildByPath('imgBg/labTime')!.getComponent(Label)!.string, '01:25');
    assert.equal(root.getChildByPath('imgBg/ndEnergyAct')!.active, false);
    assert.equal(root.getChildByPath('imgBg/ndStar/imgStar1')!.active, true);
    assert.equal(root.getChildByPath('imgBg/ndStar/imgStar2')!.active, true);
    assert.equal(root.getChildByPath('imgBg/ndStar/imgStar3')!.active, false);
    assert.ok(root.getComponent(BlockInputEvents));
    assert.equal(root.getChildByName('ndBackdrop')!.getSiblingIndex(), 0);

    const imgMap = root.getChildByPath('imgBg/imgMapBg/imgMap')!;
    const sprite = imgMap.getComponent(Sprite)!;
    await waitFor(() => !!sprite.spriteFrame && bundleCalls().some((call) => call.path.includes('texture/gamebg/3')), '房间预览未加载');
    assert.equal(sprite.spriteFrame!.originalSize.width, 1220);
    assert.ok(bundleCalls().some((call) => call.bundle === 'assets_level' && call.path === 'texture/gamebg/3/spriteFrame'));
    const mapTf = imgMap.getComponent(UITransform)!;
    assert.ok(mapTf.contentSize.width >= 489);
    assert.equal(imgMap.scale.x, 1);
});

test('onAdded 未传 bg 时按当前关卡摘要的 bg 加载预览背景', async () => {
    const { root, comp } = createWinPopup();
    comp.onAdded({ level: 1, stars: 3, elapsed: 0 });
    await waitFor(
        () => bundleCalls().some((call) => call.bundle === 'assets_level' && call.path === 'texture/gamebg/1/spriteFrame'),
        '未按关卡摘要 bg 加载背景'
    );
    const sprite = root.getChildByPath('imgBg/imgMapBg/imgMap')!.getComponent(Sprite)!;
    await waitFor(() => !!sprite.spriteFrame, '预览背景未设置');
});

test('onClickNextLevel 体力充足：扣 1 体力、关闭自身并进入下一关', async () => {
    const stub = stubLayer();
    try {
        const { comp } = createWinPopup();
        comp.onAdded({ level: 1, stars: 3, elapsed: 10 });
        await comp.onClickNextLevel();
        assert.equal(UserData.instance.data.energy, 4);
        assert.deepEqual(stub.closed, [UIID.WinPopup]);
        assert.deepEqual(stub.opened, [{ id: UIID.GameLayer, params: { level: 2 } }]);
    } finally {
        stub.restore();
    }
});

test('onClickNextLevel 体力不足：打开 AddEnergyPopup，不进入下一关也不关闭自身', async () => {
    const stub = stubLayer();
    try {
        const { comp } = createWinPopup();
        comp.onAdded({ level: 1, stars: 3, elapsed: 10 });
        UserData.instance.data.energy = 0;
        await comp.onClickNextLevel();
        assert.equal(UserData.instance.data.energy, 0);
        assert.deepEqual(stub.closed, []);
        assert.deepEqual(stub.opened, [{ id: UIID.AddEnergyPopup, params: undefined }]);
    } finally {
        stub.restore();
    }
});

test('onClickNextLevel 在 315 关：回首页并 toast 已通关全部关卡', async () => {
    const stub = stubLayer();
    try {
        const { comp } = createWinPopup();
        comp.onAdded({ level: 315, stars: 3, elapsed: 10 });
        await comp.onClickNextLevel();
        assert.equal(UserData.instance.data.energy, 4);
        assert.deepEqual(stub.closed, [UIID.WinPopup, UIID.GameLayer]);
        assert.deepEqual(stub.opened, [{ id: UIID.HomeLayer, params: undefined }]);
        assert.deepEqual(stub.toasts, ['已通关全部关卡']);
    } finally {
        stub.restore();
    }
});

test('onClickHome 关闭弹窗与玩法页并回到首页', () => {
    const stub = stubLayer();
    try {
        const { comp } = createWinPopup();
        comp.onAdded({ level: 1, stars: 3, elapsed: 10 });
        comp.onClickHome();
        assert.deepEqual(stub.closed, [UIID.WinPopup, UIID.GameLayer]);
        assert.deepEqual(stub.opened, [{ id: UIID.HomeLayer, params: undefined }]);
    } finally {
        stub.restore();
    }
});
