import { _decorator, Button, Color, Graphics, instantiate, Label, Layout, Mask, Node, ScrollView, UITransform, Widget } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { UserData } from '../core/UserData';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

interface MockRankEntry {
    name: string;
    stars: number;
    isSelf?: boolean;
}

const MOCK_PLAYERS: MockRankEntry[] = [
    { name: '收纳大师兄', stars: 268 },
    { name: '小橘子汽水', stars: 245 },
    { name: '治愈系整理师', stars: 218 },
    { name: '懒洋洋的猫', stars: 192 },
    { name: '星光满屋', stars: 174 },
    { name: '奶茶加珍珠', stars: 156 },
    { name: '强迫症福音', stars: 138 },
    { name: '清风徐来', stars: 120 },
    { name: '小熊软糖', stars: 105 },
    { name: '周末大扫除', stars: 88 },
    { name: '向日葵花田', stars: 72 },
    { name: '棉花糖云朵', stars: 56 },
    { name: '柠檬不酸', stars: 42 },
    { name: '糖果屋', stars: 30 },
    { name: '青柠薄荷', stars: 21 },
    { name: '小鹿乱撞', stars: 15 },
    { name: '气泡苏打', stars: 9 },
    { name: '初学者小新', stars: 3 },
];

/**
 * 排行榜弹窗（1:1 绑定 popup/RankPopup.prefab，内置离线 Mock 排行榜数据）
 */
@ccclass('RankPopup')
export class RankPopup extends BaseComp {
    public override onAdded(): void {
        if (!this.node.getChildByName('ndBackdrop')) {
            const bg = new Node('ndBackdrop');
            bg.addComponent(UITransform).setContentSize(900, 1800);
            const g = bg.addComponent(Graphics);
            g.fillColor = new Color(0, 0, 0, 150);
            g.rect(-450, -900, 900, 1800);
            g.fill();
            this.node.insertChild(bg, 0);
        }

        const btnExit = this.node.getChildByPath('imgBg/btnExit');
        if (btnExit) {
            const btn = btnExit.getComponent(Button);
            if (btn) btnExit.on(Button.EventType.CLICK, this.onClickClose, this);
            else btnExit.on(Node.EventType.TOUCH_END, this.onClickClose, this);
        }

        const myStars = UserData.instance.getTotalStars();
        const allList: MockRankEntry[] = [...MOCK_PLAYERS.map((p) => ({ ...p })), { name: '我', stars: myStars, isSelf: true }];
        allList.sort((a, b) => {
            if (b.stars !== a.stars) return b.stars - a.stars;
            return a.isSelf ? -1 : b.isSelf ? 1 : 0;
        });

        const myRank = allList.findIndex((e) => e.isSelf) + 1;
        this.renderOwnInfo(myRank, myStars);
        this.renderList(allList);

        const labDes = this.node.getChildByPath('imgBg/labDes')?.getComponent(Label);
        if (labDes) labDes.string = '每日更新好友星星排行（本地展示）';
    }

    private renderOwnInfo(rank: number, stars: number): void {
        const own = this.node.getChildByPath('imgBg/ndOwnInfo');
        if (!own) return;

        const ownRankNode = own.getChildByName('labRank');
        const ownRank1Node = own.getChildByName('labRank_1');
        if (ownRankNode) {
            ownRankNode.active = true;
            const lbl = ownRankNode.getComponent(Label);
            if (lbl) lbl.string = `${rank}`;
        }
        if (ownRank1Node) {
            ownRank1Node.active = false;
        }
        const ownRemote = own.getChildByName('ndIconRemote');
        if (ownRemote) ownRemote.active = false;

        const ownName = own.getChildByName('labName')?.getComponent(Label);
        if (ownName) ownName.string = '我（当前玩家）';
        const ownStar = own.getChildByName('labStarNum')?.getComponent(Label);
        if (ownStar) ownStar.string = `${stars}`;
    }

    private renderList(entries: MockRankEntry[]): void {
        const listHost = this.node.getChildByPath('imgBg/ndListView');
        const template = this.node.getChildByPath('imgBg/ndItem');
        if (!listHost || !template) return;
        template.active = false;

        const hostTf = listHost.getComponent(UITransform);
        const viewW = hostTf?.contentSize.width || 600;
        const viewH = hostTf?.contentSize.height || 950;

        let contentNode = listHost.getChildByPath('view/content');
        if (!contentNode) {
            const sv = listHost.getComponent(ScrollView) || listHost.addComponent(ScrollView);
            sv.vertical = true;
            sv.horizontal = false;
            sv.inertia = true;
            sv.elastic = true;

            const view = new Node('view');
            const viewTf = view.addComponent(UITransform);
            viewTf.setContentSize(viewW, viewH);
            viewTf.setAnchorPoint(0.5, 0.5);
            view.setPosition(0, 0, 0);
            view.addComponent(Mask);
            const w = view.addComponent(Widget);
            w.isAlignTop = w.isAlignBottom = w.isAlignLeft = w.isAlignRight = true;
            w.top = w.bottom = w.left = w.right = 0;
            listHost.addChild(view);

            contentNode = new Node('content');
            const cTf = contentNode.addComponent(UITransform);
            cTf.setContentSize(viewW, viewH);
            cTf.setAnchorPoint(0.5, 1);
            contentNode.setPosition(0, viewH * 0.5, 0);

            const layout = contentNode.addComponent(Layout);
            layout.type = Layout.Type.VERTICAL;
            layout.resizeMode = Layout.ResizeMode.CONTAINER;
            layout.paddingTop = 10;
            layout.paddingBottom = 10;
            layout.spacingY = 10;

            view.addChild(contentNode);
            sv.content = contentNode;
        }
        contentNode.removeAllChildren();

        entries.forEach((entry, idx) => {
            const rank = idx + 1;
            const item = instantiate(template);
            contentNode!.addChild(item);
            item.setPosition(0, 0, 0);
            item.active = true;

            const c1 = item.getChildByName('img_Card1');
            const c2 = item.getChildByName('img_Card2');
            const c3 = item.getChildByName('img_Card3');
            const c4 = item.getChildByName('img_Card4');
            if (c1) c1.active = rank === 1;
            if (c2) c2.active = rank === 2;
            if (c3) c3.active = rank === 3;
            if (c4) c4.active = rank >= 4;

            const t1 = item.getChildByName('img_top1');
            const t2 = item.getChildByName('img_top2');
            const t3 = item.getChildByName('img_top3');
            if (t1) t1.active = rank === 1;
            if (t2) t2.active = rank === 2;
            if (t3) t3.active = rank === 3;

            const rankNode = item.getChildByName('labRank');
            if (rankNode) {
                rankNode.active = rank >= 4;
                const lbl = rankNode.getComponent(Label);
                if (lbl) lbl.string = `${rank}`;
            }

            const remote = item.getChildByName('ndIconRemote');
            if (remote) remote.active = false;

            const nameLbl = item.getChildByName('labName')?.getComponent(Label);
            if (nameLbl) nameLbl.string = entry.isSelf ? `${entry.name}（我）` : entry.name;

            const starLbl = item.getChildByName('labStarNum')?.getComponent(Label);
            if (starLbl) starLbl.string = `${entry.stars}`;
        });
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
