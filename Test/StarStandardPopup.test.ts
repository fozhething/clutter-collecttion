/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Label, Node } from 'cc';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { StarStandardPopup } from '../assets/scripts/popups/StarStandardPopup';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
    (GameLayer as any).current = null;
});

function createPopup(): { root: Node; comp: StarStandardPopup } {
    const root = makeNodeTree('StarStandardPopup', { children: { title: { label: '' } } });
    const comp = root.addComponent(StarStandardPopup) as StarStandardPopup;
    comp.uiId = UIID.StarStandardPopup;
    return { root, comp };
}

test('onAdded：玩法页为空时使用默认阈值 90/150 生成标题', () => {
    const { root, comp } = createPopup();
    comp.onAdded();
    assert.equal(
        root.getChildByName('title')!.getComponent(Label)!.string,
        '三星：≤ 90 秒 | 二星：≤ 150 秒 | 一星：通关'
    );
});

test('onAdded：存在玩法页时按 GameLayer.current.getStarTimes() 生成标题', () => {
    (GameLayer as any).current = {
        getStarTimes: () => ({ threeStarTime: 120, twoStarTime: 240 }),
    };
    const { root, comp } = createPopup();
    comp.onAdded();
    assert.equal(
        root.getChildByName('title')!.getComponent(Label)!.string,
        '三星：≤ 120 秒 | 二星：≤ 240 秒 | 一星：通关'
    );
});

test('点击节点关闭自身', () => {
    const closed: UIID[] = [];
    const lm = LayerManager.instance;
    const originalClose = lm.close.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        const { root, comp } = createPopup();
        comp.onAdded();
        root.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(closed, [UIID.StarStandardPopup]);
    } finally {
        lm.close = originalClose;
    }
});
