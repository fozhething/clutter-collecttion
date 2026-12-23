/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { AudioSource, Button, EventTouch, Label, Node, Sprite } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import { UserData } from '../assets/scripts/core/UserData';
import { AlbumLayer } from '../assets/scripts/layers/AlbumLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { bundleCalls, installDefaultBundleLoader, makeNodeTree, resetMock, waitFor } from './helpers';

function resetAudio(): void {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
}

beforeEach(async () => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    resetAudio();
    installDefaultBundleLoader();
    await ConfigLoader.loadAll();
});

function photoSlot(): any {
    return { children: { Locked: {}, Image: { sprite: true } } };
}

function createAlbumNode(): { root: Node; comp: AlbumLayer } {
    const bookChildren: any = {
        Theme: { label: '' },
        Status: {},
        Retry: {},
    };
    for (let i = 1; i <= 6; i++) {
        bookChildren[`Photo${i}`] = photoSlot();
    }
    const root = makeNodeTree('AlbumLayer', {
        children: {
            Content: {
                children: {
                    Back: {},
                    Book: { children: bookChildren },
                },
            },
        },
    });
    const comp = root.addComponent(AlbumLayer) as AlbumLayer;
    comp.uiId = UIID.AlbumLayer;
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

test('真实相册 48 张照片分 8 页；第 1 页 6 个槽位、主题温馨日常、分页 1 / 8，未解锁显示锁并隐藏图片', () => {
    assert.equal(ConfigLoader.albumPhotos.length, 48);
    const { root, comp } = createAlbumNode();
    comp.onAdded();

    assert.equal(root.getChildByPath('Content/Book/Theme')!.getComponent(Label)!.string, '温馨日常');
    assert.equal(root.getChildByPath('Content/Book/Status')!.active, false);
    assert.equal(root.getChildByPath('Content/Book/Retry')!.active, false);
    const bar = root.getChildByPath('Content/ndPagination')!;
    assert.ok(bar);
    assert.equal(root.getChildByPath('Content/ndPagination/labPage')!.getComponent(Label)!.string, '1 / 8');
    assert.equal(root.getChildByPath('Content/ndPagination/btnPrev')!.getComponent(Button)!.interactable, false);
    assert.equal(root.getChildByPath('Content/ndPagination/btnNext')!.getComponent(Button)!.interactable, true);

    for (let i = 1; i <= 6; i++) {
        const slot = root.getChildByPath(`Content/Book/Photo${i}`)!;
        assert.equal(slot.active, true, `Photo${i} 应显示`);
        assert.equal(slot.getChildByName('Locked')!.active, true);
        assert.equal(slot.getChildByName('Image')!.active, false);
    }
});

test('已解锁照片：隐藏 Locked、显示 Image 并按 assets_level → assets_bundle 顺序加载与缩放', async () => {
    UserData.instance.unlockPhoto('photo-001');
    const { root, comp } = createAlbumNode();
    comp.onAdded();

    const slot1 = root.getChildByPath('Content/Book/Photo1')!;
    assert.equal(slot1.getChildByName('Locked')!.active, false);
    const image1 = slot1.getChildByName('Image')!;
    assert.equal(image1.active, true);
    const sprite1 = image1.getComponent(Sprite)!;
    await waitFor(() => !!sprite1.spriteFrame, '已解锁照片未加载');
    assert.equal(image1.scale.x, 0.5);
    assert.equal(image1.scale.y, 0.5);
    const calls = bundleCalls().filter((call) => call.path.includes('texture/album/img_photo_1/spriteFrame'));
    assert.deepEqual(
        calls.map((call) => call.bundle),
        ['assets_level']
    );

    const slot2 = root.getChildByPath('Content/Book/Photo2')!;
    assert.equal(slot2.getChildByName('Locked')!.active, true);
    assert.equal(slot2.getChildByName('Image')!.active, false);
});

test('相册图片加载回退：assets_level 失败走 assets_bundle，仍失败回退通用占位图', async () => {
    UserData.instance.unlockPhoto('photo-001');
    installDefaultBundleLoader({
        overrides: {
            'assets_level:texture/album/img_photo_1/spriteFrame': new Error('missing level image'),
            'assets_bundle:texture/album/img_photo_1/spriteFrame': new Error('missing bundle image'),
        },
    });
    const { root, comp } = createAlbumNode();
    comp.onAdded();

    const sprite = root.getChildByPath('Content/Book/Photo1/Image')!.getComponent(Sprite)!;
    await waitFor(() => !!sprite.spriteFrame, '占位图未加载');
    const paths = bundleCalls()
        .filter((call) => call.bundle === 'assets_bundle' || call.bundle === 'assets_level' || call.bundle === 'resources')
        .filter((call) => call.path.includes('texture/album/'))
        .map((call) => `${call.bundle}:${call.path}`);
    assert.deepEqual(paths, [
        'assets_level:texture/album/img_photo_1/spriteFrame',
        'assets_bundle:texture/album/img_photo_1/spriteFrame',
        'assets_bundle:texture/album/img_photo/spriteFrame',
    ]);
});

test('点击照片：未解锁 toast 解锁关卡提示，已解锁打开 PhotoPopup 并传入配置', () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createAlbumNode();
        comp.onAdded();

        root.getChildByPath('Content/Book/Photo1')!.emit(Node.EventType.TOUCH_END);
        root.getChildByPath('Content/Book/Photo2')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.toasts, ['通关第 35 关解锁该照片', '通关第 6 关解锁该照片']);
        assert.deepEqual(stub.opened, []);

        UserData.instance.unlockPhoto('photo-001');
        const newRoot = createAlbumNode();
        newRoot.comp.onAdded();
        newRoot.root.getChildByPath('Content/Book/Photo1')!.emit(Node.EventType.TOUCH_END);
        assert.equal(stub.opened.length, 1);
        assert.equal(stub.opened[0].id, UIID.PhotoPopup);
        assert.equal(stub.opened[0].params.photoId, 'photo-001');
        assert.equal(stub.opened[0].params.level, 35);
        assert.equal(stub.opened[0].params.image, 'texture/album/img_photo_1');
    } finally {
        stub.restore();
    }
});

test('翻页：按钮与左右滑动更新页码与主题，首尾不可越界', async () => {
    const { root, comp } = createAlbumNode();
    comp.onAdded();

    const next = root.getChildByPath('Content/ndPagination/btnNext')!;
    const prev = root.getChildByPath('Content/ndPagination/btnPrev')!;
    const pageLabel = () => root.getChildByPath('Content/ndPagination/labPage')!.getComponent(Label)!.string;
    const theme = () => root.getChildByPath('Content/Book/Theme')!.getComponent(Label)!.string;

    next.emit(Button.EventType.CLICK);
    assert.equal(pageLabel(), '2 / 8');
    assert.equal(theme(), '家庭旅行');
    assert.equal(prev.getComponent(Button)!.interactable, true);

    prev.emit(Button.EventType.CLICK);
    assert.equal(pageLabel(), '1 / 8');
    assert.equal(theme(), '温馨日常');
    prev.emit(Button.EventType.CLICK);
    assert.equal(pageLabel(), '1 / 8');

    const book = root.getChildByPath('Content/Book')!;
    book.emit(Node.EventType.TOUCH_START, new (EventTouch as any)(300, 0));
    book.emit(Node.EventType.TOUCH_END, new (EventTouch as any)(200, 0));
    assert.equal(pageLabel(), '2 / 8');
    assert.equal(theme(), '家庭旅行');

    book.emit(Node.EventType.TOUCH_START, new (EventTouch as any)(200, 0));
    book.emit(Node.EventType.TOUCH_END, new (EventTouch as any)(300, 0));
    assert.equal(pageLabel(), '1 / 8');
    assert.equal(theme(), '温馨日常');

    for (let i = 0; i < 10; i++) {
        next.emit(Button.EventType.CLICK);
    }
    assert.equal(pageLabel(), '8 / 8');
    next.emit(Button.EventType.CLICK);
    assert.equal(pageLabel(), '8 / 8');
});

test('翻页播放 sound/turnPage，Content/Back 播放 clickButton 并关闭相册', async () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createAlbumNode();
        AudioManager.instance.init(root);
        comp.onAdded();

        root.getChildByPath('Content/ndPagination/btnNext')!.emit(Button.EventType.CLICK);
        await waitFor(
            () => ((AudioManager.instance as any)._effectSource as any).oneShotCalls.length >= 1,
            '翻页音效未播放'
        );
        root.getChildByPath('Content/Back')!.emit(Button.EventType.CLICK);
        await waitFor(
            () => ((AudioManager.instance as any)._effectSource as any).oneShotCalls.length >= 2,
            '关闭音效未播放'
        );
        const names = ((AudioManager.instance as any)._effectSource as any).oneShotCalls.map(
            (call) => call.clip.name
        );
        assert.deepEqual(names, ['sound/turnPage', 'sound/clickButton']);
        assert.deepEqual(stub.closed, [UIID.AlbumLayer]);
    } finally {
        stub.restore();
    }
});
