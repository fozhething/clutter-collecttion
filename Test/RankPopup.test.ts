/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Label, Node } from 'cc';
import { UserData } from '../assets/scripts/core/UserData';
import { RankPopup } from '../assets/scripts/popups/RankPopup';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
});

function createRankPopup(): { root: Node; comp: RankPopup } {
    const itemChildren: any = {
        img_Card1: {},
        img_Card2: {},
        img_Card3: {},
        img_Card4: {},
        img_top1: {},
        img_top2: {},
        img_top3: {},
        labRank: { label: '' },
        ndIconRemote: {},
        labName: { label: '' },
        labStarNum: { label: '' },
    };
    const root = makeNodeTree('RankPopup', {
        children: {
            imgBg: {
                children: {
                    btnExit: {},
                    labDes: { label: '' },
                    ndOwnInfo: {
                        children: {
                            labRank: { label: '' },
                            labRank_1: {},
                            ndIconRemote: {},
                            labName: { label: '' },
                            labStarNum: { label: '' },
                        },
                    },
                    ndListView: { size: { width: 600, height: 950 } },
                    ndItem: { children: itemChildren },
                },
            },
        },
    });
    const comp = root.addComponent(RankPopup) as RankPopup;
    comp.uiId = UIID.RankPopup;
    return { root, comp };
}

test('按总星数插入 18 名 Mock 玩家：渲染自己排名/星星、19 行列表与前三名卡片图标', () => {
    UserData.instance.data.levelStars = { 1: 3, 2: 2, 3: 1 };
    const { root, comp } = createRankPopup();

    comp.onAdded();

    const own = root.getChildByPath('imgBg/ndOwnInfo')!;
    assert.equal(own.getChildByName('labRank')!.getComponent(Label)!.string, '18');
    assert.equal(own.getChildByName('labRank_1')!.active, false);
    assert.equal(own.getChildByName('ndIconRemote')!.active, false);
    assert.equal(own.getChildByName('labName')!.getComponent(Label)!.string, '我（当前玩家）');
    assert.equal(own.getChildByName('labStarNum')!.getComponent(Label)!.string, '6');
    assert.equal(
        root.getChildByPath('imgBg/labDes')!.getComponent(Label)!.string,
        '每日更新好友星星排行（本地展示）'
    );

    const content = root.getChildByPath('imgBg/ndListView/view/content')!;
    assert.ok(content);
    assert.equal(content.children.length, 19);

    const first = content.children[0];
    assert.equal(first.getChildByName('img_Card1')!.active, true);
    assert.equal(first.getChildByName('img_Card2')!.active, false);
    assert.equal(first.getChildByName('img_top1')!.active, true);
    assert.equal(first.getChildByName('img_top2')!.active, false);
    assert.equal(first.getChildByName('labRank')!.active, false);
    assert.equal(first.getChildByName('labName')!.getComponent(Label)!.string, '收纳大师兄');
    assert.equal(first.getChildByName('labStarNum')!.getComponent(Label)!.string, '268');
    assert.equal(first.getChildByName('ndIconRemote')!.active, false);

    const second = content.children[1];
    assert.equal(second.getChildByName('img_Card2')!.active, true);
    assert.equal(second.getChildByName('img_top2')!.active, true);

    const third = content.children[2];
    assert.equal(third.getChildByName('img_Card3')!.active, true);
    assert.equal(third.getChildByName('img_top3')!.active, true);

    const fourth = content.children[3];
    assert.equal(fourth.getChildByName('img_Card4')!.active, true);
    assert.equal(fourth.getChildByName('labRank')!.active, true);
    assert.equal(fourth.getChildByName('labRank')!.getComponent(Label)!.string, '4');

    const self = content.children[17];
    assert.equal(self.getChildByName('labName')!.getComponent(Label)!.string, '我（我）');
    assert.equal(self.getChildByName('labStarNum')!.getComponent(Label)!.string, '6');
    assert.equal(self.getChildByName('labRank')!.getComponent(Label)!.string, '18');
    assert.equal(self.getChildByName('labRank')!.active, true);

    for (const child of content.children) {
        assert.equal(child.getChildByName('ndIconRemote')!.active, false);
    }
});

test('点击关闭按钮播放音效并关闭弹窗', () => {
    const closed: UIID[] = [];
    const lm = LayerManager.instance;
    const originalClose = lm.close.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        const { root, comp } = createRankPopup();
        comp.onAdded();
        root.getChildByPath('imgBg/btnExit')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(closed, [UIID.RankPopup]);
    } finally {
        lm.close = originalClose;
    }
});
