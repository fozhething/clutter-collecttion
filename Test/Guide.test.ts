/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Node } from 'cc';
import { StorageManager } from '../assets/scripts/core/StorageManager';
import { UserData } from '../assets/scripts/core/UserData';
import { Guide } from '../assets/scripts/layers/Guide';
import { LayerType, UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
});

afterEach(() => {
    LayerManager.instance.reset();
});

function createGuideTree(): Node {
    return makeNodeTree('Guide', {
        children: {
            OverlayNode: {
                children: {
                    spbg: {},
                    TouchNode: { active: false },
                },
            },
        },
    });
}

test('onAdded 激活 TouchNode，点击 spbg / TouchNode / 根节点均可推进并关闭引导', () => {
    const lm = LayerManager.instance;
    const closed: UIID[] = [];
    const originalClose = lm.close.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        const root = createGuideTree();
        const comp = root.addComponent(Guide) as Guide;
        comp.uiId = UIID.Guide;
        comp.onAdded();

        const touchNode = root.getChildByPath('OverlayNode/TouchNode')!;
        assert.equal(touchNode.active, true);

        const spbg = root.getChildByPath('OverlayNode/spbg')!;
        spbg.emit(Node.EventType.TOUCH_END);
        assert.equal(UserData.instance.data.guideCompleted, true);
        assert.equal(StorageManager.getItem<any>('user_save_v1', {}).guideCompleted, true);
        assert.deepEqual(closed, [UIID.Guide]);

        UserData.instance.data.guideCompleted = false;
        touchNode.emit(Node.EventType.TOUCH_END);
        assert.equal(UserData.instance.data.guideCompleted, true);
        assert.deepEqual(closed, [UIID.Guide, UIID.Guide]);

        UserData.instance.data.guideCompleted = false;
        root.emit(Node.EventType.TOUCH_END);
        assert.equal(UserData.instance.data.guideCompleted, true);
        assert.deepEqual(closed, [UIID.Guide, UIID.Guide, UIID.Guide]);
        assert.equal(StorageManager.getItem<any>('user_save_v1', {}).guideCompleted, true);
    } finally {
        lm.close = originalClose;
    }
});

test('通过 LayerManager 打开：点击后引导节点被关闭销毁，重复点击不报错', async () => {
    const lm = LayerManager.instance;
    const canvas = new Node('Canvas');
    lm.init(canvas);
    lm.registerFactory(UIID.Guide, () => {
        const node = createGuideTree();
        node.addComponent(Guide);
        return node;
    });

    const guideNode = await lm.open(UIID.Guide);
    assert.ok(guideNode);
    const dialogLayer = canvas.getChildByName(LayerType.Dialog)!;
    assert.equal(dialogLayer.children.includes(guideNode!), true);
    assert.equal(UserData.instance.data.guideCompleted, false);

    const spbg = guideNode!.getChildByPath('OverlayNode/spbg')!;
    spbg.emit(Node.EventType.TOUCH_END);

    assert.equal(UserData.instance.data.guideCompleted, true);
    assert.equal(StorageManager.getItem<any>('user_save_v1', {}).guideCompleted, true);
    assert.equal(dialogLayer.children.length, 0);
    assert.equal((guideNode as any)._destroyed, true);

    // 幂等：重复点击不抛错
    assert.doesNotThrow(() => spbg.emit(Node.EventType.TOUCH_END));
    assert.equal(UserData.instance.data.guideCompleted, true);
});
