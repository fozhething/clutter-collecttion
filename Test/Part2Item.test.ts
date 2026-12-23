/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Node, Sprite } from 'cc';
import { Part2Item } from '../assets/scripts/game/Part2Item';
import { bundleCalls, installDefaultBundleLoader, makeNodeTree, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

function createPart2(): { root: Node; comp: Part2Item } {
    const root = makeNodeTree('Part2Item', {
        children: {
            ndInfo: { children: { img: { sprite: true } } },
            ndAd: {},
            ndHint: {},
        },
    });
    const comp = root.addComponent(Part2Item) as Part2Item;
    return { root, comp };
}

test('setData(null,false)：显示 ndInfo、隐藏 ndAd/ndHint、清空图标', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { root, comp } = createPart2();
    const icon = root.getChildByPath('ndInfo/img')!.getComponent(Sprite)!;

    await comp.setData(null, false);

    assert.equal(root.active, true);
    assert.equal(root.getChildByName('ndInfo')!.active, true);
    assert.equal(root.getChildByName('ndAd')!.active, false);
    assert.equal(root.getChildByName('ndHint')!.active, false);
    assert.equal(comp.itemData, null);
    assert.equal(icon.spriteFrame, null);
});

test('setData(null,true)：显示 ndAd、隐藏 ndInfo、清空图标', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { root, comp } = createPart2();
    const icon = root.getChildByPath('ndInfo/img')!.getComponent(Sprite)!;

    await comp.setData({ instanceId: 'x#0', type: '103', assetId: '103-2' }, true);

    assert.equal(root.active, true);
    assert.equal(root.getChildByName('ndInfo')!.active, false);
    assert.equal(root.getChildByName('ndAd')!.active, true);
    assert.equal(comp.itemData, null);
    assert.equal(icon.spriteFrame, null);
});

test('setData 真实物品：从 assets_bundle 加载贴图、按最大边 62 缩放并播放弹入动画', async () => {
    installDefaultBundleLoader({
        prefabForMissing: true,
        spriteSizes: { '103-2': { width: 310, height: 124 } },
    });
    const { root, comp } = createPart2();
    const iconNode = root.getChildByPath('ndInfo/img')!;
    const icon = iconNode.getComponent(Sprite)!;

    await comp.setData({ instanceId: 'i', type: '103', assetId: '103-2' }, false);

    assert.equal(root.getChildByName('ndInfo')!.active, true);
    assert.equal(root.getChildByName('ndAd')!.active, false);
    assert.deepEqual(comp.itemData, { instanceId: 'i', type: '103', assetId: '103-2' });
    assert.ok(icon.spriteFrame);
    assert.ok(
        bundleCalls().some(
            (call) => call.bundle === 'assets_bundle' && call.path === 'texture/type/103-2/spriteFrame'
        )
    );
    assert.ok(Math.abs(iconNode.scale.x - 0.2) < 1e-9);
    assert.ok(Math.abs(iconNode.scale.y - 0.2) < 1e-9);

    comp.playPopIn();
    assert.ok(Math.abs(iconNode.scale.x - 0.2) < 1e-9);
    assert.ok(Math.abs(iconNode.scale.y - 0.2) < 1e-9);
});

test('setData 贴图回退：assets_bundle 失败走 assets_items；小图保持原始比例（缩放为 1）', async () => {
    installDefaultBundleLoader({
        prefabForMissing: true,
        spriteSizes: { '103-2': { width: 310, height: 124 }, '103-3': { width: 30, height: 40 } },
        overrides: {
            'assets_bundle:texture/type/103-2/spriteFrame': new Error('missing bundle texture'),
        },
    });
    const { root, comp } = createPart2();
    const iconNode = root.getChildByPath('ndInfo/img')!;
    const icon = iconNode.getComponent(Sprite)!;

    await comp.setData({ instanceId: 'i', type: '103', assetId: '103-2' }, false);
    assert.ok(icon.spriteFrame);
    const fallbackCalls = bundleCalls()
        .filter((call) => call.path === 'texture/type/103-2/spriteFrame')
        .map((call) => call.bundle);
    assert.deepEqual(fallbackCalls, ['assets_bundle', 'assets_items']);
    assert.ok(Math.abs(iconNode.scale.x - 0.2) < 1e-9);

    await comp.setData({ instanceId: 'j', type: '103', assetId: '103-3' }, false);
    assert.ok(icon.spriteFrame);
    assert.equal(iconNode.scale.x, 1);
    assert.equal(iconNode.scale.y, 1);
});
