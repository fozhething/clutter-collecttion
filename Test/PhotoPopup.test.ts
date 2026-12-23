/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Button, Label, Node, Sprite } from 'cc';
import { PhotoPopup } from '../assets/scripts/popups/PhotoPopup';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { bundleCalls, installDefaultBundleLoader, makeNodeTree, resetMock, waitFor } from './helpers';

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
    installDefaultBundleLoader();
});

const PHOTO_CFG = {
    level: 6,
    photoId: 'photo-002',
    theme: 1,
    themeName: '温馨日常',
    slot: 2,
    image: 'texture/album/img_photo_2',
};

function createPhotoPopup(): { root: Node; comp: PhotoPopup } {
    const panel = (buttonName: string): any => ({
        children: {
            [buttonName]: { button: true },
            Theme: { label: '' },
            Hint: { label: '' },
            PhotoFrame: {
                size: { width: 420, height: 420 },
                children: { Image: { sprite: true, size: { width: 420, height: 420 } } },
            },
        },
    });
    const root = makeNodeTree('PhotoPopup', {
        children: {
            Content: panel('Close'),
            Acquisition: panel('Confirm'),
        },
    });
    const comp = root.addComponent(PhotoPopup) as PhotoPopup;
    comp.uiId = UIID.PhotoPopup;
    return { root, comp };
}

function stubClose(): { closed: UIID[]; restore: () => void } {
    const lm = LayerManager.instance;
    const closed: UIID[] = [];
    const originalClose = lm.close.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    return {
        closed,
        restore: () => {
            lm.close = originalClose;
        },
    };
}

test('普通查看模式：显示 Content 隐藏 Acquisition，渲染主题/提示并加载图片', async () => {
    const { root, comp } = createPhotoPopup();
    await comp.onAdded({ ...PHOTO_CFG, isAcquisition: false });

    assert.equal(root.getChildByName('Content')!.active, true);
    assert.equal(root.getChildByName('Acquisition')!.active, false);
    assert.equal(root.getChildByPath('Content/Theme')!.getComponent(Label)!.string, '温馨日常');
    assert.equal(root.getChildByPath('Content/Hint')!.getComponent(Label)!.string, '第 6 关纪念照片');

    const image = root.getChildByPath('Content/PhotoFrame/Image')!;
    const sprite = image.getComponent(Sprite)!;
    await waitFor(() => !!sprite.spriteFrame, '图片未加载');
    assert.equal(image.scale.x, 1);
    assert.equal(image.scale.y, 1);
    const call = bundleCalls().find((item) => item.path === 'texture/album/img_photo_2/spriteFrame');
    assert.ok(call);
    assert.equal(call!.bundle, 'assets_level');
    assert.equal(root.getChildByPath('Acquisition/Theme')!.getComponent(Label)!.string, '');
});

test('获得照片模式：隐藏 Content 显示 Acquisition，同样渲染主题/提示并加载图片', async () => {
    const { root, comp } = createPhotoPopup();
    await comp.onAdded({ ...PHOTO_CFG, isAcquisition: true });

    assert.equal(root.getChildByName('Content')!.active, false);
    assert.equal(root.getChildByName('Acquisition')!.active, true);
    assert.equal(root.getChildByPath('Acquisition/Theme')!.getComponent(Label)!.string, '温馨日常');
    assert.equal(root.getChildByPath('Acquisition/Hint')!.getComponent(Label)!.string, '第 6 关纪念照片');
    const sprite = root.getChildByPath('Acquisition/PhotoFrame/Image')!.getComponent(Sprite)!;
    await waitFor(() => !!sprite.spriteFrame, '获得模式图片未加载');
    assert.equal(root.getChildByPath('Content/PhotoFrame/Image')!.getComponent(Sprite)!.spriteFrame, null);
});

test('图片加载回退 assets_bundle 并按相框最大边等比缩放', async () => {
    installDefaultBundleLoader({
        albumSizes: { img_photo_2: { width: 1000, height: 500 } },
        overrides: {
            'assets_level:texture/album/img_photo_2/spriteFrame': new Error('missing level image'),
        },
    });
    const { root, comp } = createPhotoPopup();
    await comp.onAdded(PHOTO_CFG);

    const image = root.getChildByPath('Content/PhotoFrame/Image')!;
    const sprite = image.getComponent(Sprite)!;
    await waitFor(() => !!sprite.spriteFrame, '回退图片未加载');
    const paths = bundleCalls()
        .filter((call) => call.path.includes('texture/album/img_photo_2/spriteFrame'))
        .map((call) => `${call.bundle}:${call.path}`);
    assert.deepEqual(paths, [
        'assets_level:texture/album/img_photo_2/spriteFrame',
        'assets_bundle:texture/album/img_photo_2/spriteFrame',
    ]);
    const expectedScale = (420 * 0.88) / 1000;
    assert.ok(Math.abs(image.scale.x - expectedScale) < 1e-9);
    assert.ok(Math.abs(image.scale.y - expectedScale) < 1e-9);
});

test('Content/Close 与 Acquisition/Confirm 两个关闭按钮都关闭弹窗自身', async () => {
    const stub = stubClose();
    try {
        const first = createPhotoPopup();
        await first.comp.onAdded({ ...PHOTO_CFG, isAcquisition: false });
        first.root.getChildByPath('Content/Close')!.emit(Button.EventType.CLICK);
        assert.deepEqual(stub.closed, [UIID.PhotoPopup]);

        const second = createPhotoPopup();
        await second.comp.onAdded({ ...PHOTO_CFG, isAcquisition: true });
        second.root.getChildByPath('Acquisition/Confirm')!.emit(Button.EventType.CLICK);
        assert.deepEqual(stub.closed, [UIID.PhotoPopup, UIID.PhotoPopup]);
    } finally {
        stub.restore();
    }
});
