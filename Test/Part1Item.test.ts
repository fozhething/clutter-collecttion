/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Label, Node, Sprite } from 'cc';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import { Part1Item } from '../assets/scripts/game/Part1Item';
import { bundleCalls, installDefaultBundleLoader, makeNodeTree, resetMock, waitFor } from './helpers';

beforeEach(async () => {
    resetMock();
    installDefaultBundleLoader({ prefabForMissing: true });
    await ConfigLoader.loadAll();
});

function createPart1(): { root: Node; comp: Part1Item } {
    const root = makeNodeTree('Part1Item', {
        children: {
            ndInfo: {
                children: {
                    btnFull: {},
                    imgIcon: { sprite: true },
                    labName: { label: '' },
                    img01: {},
                    labIndex: { label: '' },
                    ndTask: {
                        children: {
                            ndLab: {
                                children: {
                                    lab_1: { label: '' },
                                    lab_2: { label: '' },
                                    lab_3: { label: '' },
                                },
                            },
                        },
                    },
                },
            },
            ndAd: {},
        },
    });
    const comp = root.addComponent(Part1Item) as Part1Item;
    return { root, comp };
}

test('setOrder 显示订单信息、名称与计数、请求分类图标并赋给 imgIcon', async () => {
    const { root, comp } = createPart1();
    await comp.setOrder(0, { type: '422', targetCount: 5, collectedCount: 2, completed: false });

    assert.equal(comp.slotIndex, 0);
    assert.ok(comp.orderState);
    assert.equal(root.active, true);
    const ndInfo = root.getChildByName('ndInfo')!;
    const ndAd = root.getChildByName('ndAd')!;
    assert.equal(ndInfo.active, true);
    assert.equal(ndAd.active, false);
    assert.equal(ndInfo.getChildByName('img01')!.active, false);
    assert.equal(ndInfo.getChildByName('btnFull')!.active, true);
    assert.equal(ndInfo.getChildByName('labIndex')!.active, false);
    assert.equal(ndInfo.getChildByName('labName')!.getComponent(Label)!.string, '杂志');
    const ndLab = ndInfo.getChildByPath('ndTask/ndLab')!;
    assert.equal(ndLab.getChildByName('lab_1')!.getComponent(Label)!.string, '2');
    assert.equal(ndLab.getChildByName('lab_2')!.getComponent(Label)!.string, '/');
    assert.equal(ndLab.getChildByName('lab_3')!.getComponent(Label)!.string, '5');

    const icon = ndInfo.getChildByName('imgIcon')!.getComponent(Sprite)!;
    await waitFor(() => !!icon.spriteFrame, '订单图标未加载');
    assert.ok(
        bundleCalls().some(
            (call) => call.bundle === 'assets_bundle' && call.path === 'texture/type/422-1/spriteFrame'
        )
    );
});

test('completed 为 true 时隐藏 btnFull；state 为 null 时隐藏整个订单节点', async () => {
    const { root, comp } = createPart1();
    await comp.setOrder(0, { type: '422', targetCount: 5, collectedCount: 5, completed: true });
    assert.equal(root.getChildByName('ndInfo')!.getChildByName('btnFull')!.active, false);
    assert.equal(root.active, true);

    await comp.setOrder(1, null);
    assert.equal(root.active, false);
    assert.equal(comp.orderState, null);
    assert.equal(comp.slotIndex, 1);
});

test('setLockedAd 显示 ndAd 隐藏 ndInfo 并清理订单状态', async () => {
    const { root, comp } = createPart1();
    await comp.setOrder(0, { type: '422', targetCount: 5, collectedCount: 0, completed: false });
    root.setScale(2, 2, 1);

    comp.setLockedAd(2);
    assert.equal(comp.slotIndex, 2);
    assert.equal(comp.orderState, null);
    assert.equal(root.active, true);
    assert.equal(root.getChildByName('ndInfo')!.active, false);
    assert.equal(root.getChildByName('ndAd')!.active, true);
    assert.equal(root.scale.x, 1);
    assert.equal(root.scale.y, 1);
});

test('refreshCount 在 collected 超过 target 时按 target 截断', async () => {
    const { root, comp } = createPart1();
    await comp.setOrder(0, { type: '422', targetCount: 5, collectedCount: 9, completed: false });
    const ndLab = root.getChildByPath('ndInfo/ndTask/ndLab')!;
    assert.equal(ndLab.getChildByName('lab_1')!.getComponent(Label)!.string, '5');
    assert.equal(ndLab.getChildByName('lab_3')!.getComponent(Label)!.string, '5');
});

test('playCollectPulse 与 playCompleteAnim 正常播放并触发回调', async () => {
    const { root, comp } = createPart1();
    await comp.setOrder(0, { type: '422', targetCount: 5, collectedCount: 1, completed: false });

    comp.playCollectPulse();
    assert.equal(root.scale.x, 1);
    assert.equal(root.scale.y, 1);

    let done = 0;
    comp.playCompleteAnim(() => {
        done++;
    });
    assert.equal(done, 1);
    assert.equal(root.getChildByName('ndInfo')!.getChildByName('img01')!.active, true);
    assert.equal(root.scale.x, 0);
    assert.equal(root.scale.y, 0);
});
