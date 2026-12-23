import { _decorator, Button, Color, instantiate, Label, Layout, Mask, Node, Sprite, UIOpacity, UITransform } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { AudioManager } from '../core/AudioManager';
import { ConfigLoader, LevelSummaryConfig } from '../core/ConfigLoader';
import { UserData } from '../core/UserData';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 选关界面（绑定 assets_bundle/prefab/layer/LevelLayer.prefab，3x4 分页网格 + 底部翻页栏）
 */
@ccclass('LevelLayer')
export class LevelLayer extends BaseComp {
    private static readonly PAGE_SIZE = 12;

    private _pageIndex = 0;
    private _totalPages = 1;
    private _gridNode: Node | null = null;
    private _pageLabel: Label | null = null;
    private _prevBtn: Node | null = null;
    private _nextBtn: Node | null = null;
    private _configs: LevelSummaryConfig[] = [];

    public override onAdded(): void {
        const btnExit = this.node.getChildByPath('ndTop/btnExit');
        if (btnExit) {
            btnExit.on(Node.EventType.TOUCH_END, this.onClickClose, this);
        }
        const btnDetail = this.node.getChildByPath('ndTop/btnDetail');
        if (btnDetail) {
            btnDetail.on(Node.EventType.TOUCH_END, () => {
                void LayerManager.instance.open(UIID.StarStandardPopup);
            }, this);
        }

        this._configs = ConfigLoader.getLevelConfigs();
        const total = this._configs.length;
        this._totalPages = Math.max(1, Math.ceil(total / LevelLayer.PAGE_SIZE));
        const curLv = UserData.instance.data.currentLevel || 1;
        this._pageIndex = Math.min(this._totalPages - 1, Math.floor(Math.max(0, curLv - 1) / LevelLayer.PAGE_SIZE));

        this.setupGridAndPagination();
        this.renderPage();
    }

    private setupGridAndPagination(): void {
        const template = this.node.getChildByName('ndItem');
        const listHost = this.node.getChildByPath('ndTop/ndListView');
        if (!template || !listHost) return;
        template.active = false;

        // 禁用 Mask 裁剪以便完整显示新徽标/阴影
        const mask = listHost.getComponent(Mask);
        if (mask) mask.enabled = false;

        const hostTf = listHost.getComponent(UITransform);
        const viewW = hostTf?.contentSize.width || 720;
        const viewH = hostTf?.contentSize.height || 940;

        this._gridNode = listHost.getChildByName('grid');
        if (!this._gridNode) {
            this._gridNode = new Node('grid');
            const gTf = this._gridNode.addComponent(UITransform);
            gTf.setContentSize(viewW, viewH);
            gTf.setAnchorPoint(0.5, 1);
            this._gridNode.setPosition(0, 0, 0);

            const layout = this._gridNode.addComponent(Layout);
            layout.type = Layout.Type.GRID;
            layout.resizeMode = Layout.ResizeMode.NONE;
            layout.startAxis = Layout.AxisDirection.HORIZONTAL;
            layout.paddingLeft = 30;
            layout.paddingRight = 30;
            layout.paddingTop = 20;
            layout.spacingX = 15;
            layout.spacingY = 25;

            listHost.addChild(this._gridNode);
        }

        const ndTop = this.node.getChildByName('ndTop') || this.node;
        if (!ndTop.getChildByName('ndPagination')) {
            const bar = new Node('ndPagination');
            bar.addComponent(UITransform).setContentSize(560, 90);
            bar.setPosition(0, -545, 0);
            ndTop.addChild(bar);

            this._prevBtn = this.createPageButton('btnPrev', '上一页', -170, () => this.onClickPrevPage());
            this._nextBtn = this.createPageButton('btnNext', '下一页', 170, () => this.onClickNextPage());
            bar.addChild(this._prevBtn);
            bar.addChild(this._nextBtn);

            const lblNode = new Node('labPage');
            lblNode.addComponent(UITransform).setContentSize(140, 50);
            const lbl = lblNode.addComponent(Label);
            lbl.fontSize = 32;
            lbl.lineHeight = 40;
            lbl.color = new Color(95, 55, 22, 255);
            lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
            lbl.verticalAlign = Label.VerticalAlign.CENTER;
            bar.addChild(lblNode);
            this._pageLabel = lbl;
        }
    }

    private createPageButton(name: string, text: string, x: number, onClick: () => void): Node {
        const btnNode = new Node(name);
        const tf = btnNode.addComponent(UITransform);
        tf.setContentSize(180, 76);
        btnNode.setPosition(x, 0, 0);

        const sp = btnNode.addComponent(Sprite);
        sp.type = Sprite.Type.SLICED;
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        AssetsManager.instance
            .loadSpriteFrame('assets_bundle', 'texture/main/btn_base04')
            .then((sf) => {
                if (sp.isValid) sp.spriteFrame = sf;
            })
            .catch(() => {});

        const btn = btnNode.addComponent(Button);
        btn.transition = Button.Transition.SCALE;
        btnNode.on(Button.EventType.CLICK, onClick, this);

        const lblNode = new Node('Label');
        lblNode.addComponent(UITransform).setContentSize(160, 50);
        lblNode.setPosition(0, 4, 0);
        const lbl = lblNode.addComponent(Label);
        lbl.string = text;
        lbl.fontSize = 30;
        lbl.lineHeight = 36;
        lbl.color = new Color(95, 55, 22, 255);
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        btnNode.addChild(lblNode);

        return btnNode;
    }

    private renderPage(): void {
        const template = this.node.getChildByName('ndItem');
        if (!template || !this._gridNode) return;
        this._gridNode.removeAllChildren();

        const maxUnlocked = UserData.instance.data.maxUnlockedLevel;
        const starsMap = UserData.instance.data.levelStars;
        const timesMap = UserData.instance.data.levelBestTimes || {};
        const all = this._configs;
        const start = this._pageIndex * LevelLayer.PAGE_SIZE;
        const pageList = all.slice(start, start + LevelLayer.PAGE_SIZE);

        for (const cfg of pageList) {
            const item = instantiate(template);
            this._gridNode.addChild(item);
            item.active = true;

            const unlocked = cfg.level <= maxUnlocked;
            const stars = starsMap[cfg.level] || 0;
            const bestTime = timesMap[cfg.level] || 0;

            const imgBg = item.getChildByName('imgBg');
            const imgBg1 = item.getChildByName('imgBg1');
            const imgTitleBg = item.getChildByName('imgTitleBg');
            const imgTitleBg1 = item.getChildByName('imgTitleBg1');
            const imgNew = item.getChildByName('imgNew');
            const ndStar = item.getChildByName('ndStar');
            const imgTime = item.getChildByName('img_time');
            const labLv = item.getChildByName('labLevel')?.getComponent(Label);
            const labNameNode = item.getChildByName('labName');
            const labName = labNameNode?.getComponent(Label);
            const labTimeNode = item.getChildByName('labTime');
            const labTime = labTimeNode?.getComponent(Label);

            if (imgBg) imgBg.active = unlocked;
            if (imgBg1) imgBg1.active = !unlocked;
            if (imgTitleBg) imgTitleBg.active = unlocked;
            if (imgTitleBg1) imgTitleBg1.active = !unlocked;
            if (imgNew) imgNew.active = !unlocked;
            if (ndStar) ndStar.active = unlocked;
            if (imgTime) imgTime.active = unlocked;
            if (labNameNode) labNameNode.active = unlocked;
            if (labTimeNode) labTimeNode.active = unlocked;

            if (labLv) labLv.string = `第${cfg.level}关`;
            if (labName) labName.string = cfg.name;
            if (labTime) {
                if (bestTime > 0) {
                    const m = String(Math.floor(bestTime / 60)).padStart(2, '0');
                    const s = String(bestTime % 60).padStart(2, '0');
                    labTime.string = `${m}:${s}`;
                } else {
                    labTime.string = '';
                }
            }

            if (unlocked) {
                for (let s = 1; s <= 3; s++) {
                    const st = item.getChildByPath(`ndStar/imgStar${s}2`);
                    if (st) st.active = s <= stars;
                }
            }

            const btn = item.getComponent(Button) || item.addComponent(Button);
            btn.transition = Button.Transition.SCALE;
            if (unlocked) {
                item.on(Button.EventType.CLICK, () => {
                    void this.onSelectLevel(cfg.level);
                }, this);
            } else {
                item.on(
                    Button.EventType.CLICK,
                    () => {
                        void AudioManager.instance.playEffect('sound/clickError');
                        void LayerManager.instance.toast('请先通关前置关卡');
                    },
                    this
                );
            }
        }

        if (this._pageLabel) {
            this._pageLabel.string = `${this._pageIndex + 1} / ${this._totalPages}`;
        }
        this.updatePageButtonState(this._prevBtn, this._pageIndex > 0);
        this.updatePageButtonState(this._nextBtn, this._pageIndex < this._totalPages - 1);
    }

    private updatePageButtonState(btnNode: Node | null, enabled: boolean): void {
        if (!btnNode) return;
        const op = btnNode.getComponent(UIOpacity) || btnNode.addComponent(UIOpacity);
        op.opacity = enabled ? 255 : 130;
        const btn = btnNode.getComponent(Button);
        if (btn) btn.interactable = enabled;
    }

    public onClickPrevPage(): void {
        if (this._pageIndex <= 0) return;
        void AudioManager.instance.playEffect('sound/clickButton');
        this._pageIndex--;
        this.renderPage();
    }

    public onClickNextPage(): void {
        if (this._pageIndex >= this._totalPages - 1) return;
        void AudioManager.instance.playEffect('sound/clickButton');
        this._pageIndex++;
        this.renderPage();
    }

    private async onSelectLevel(level: number): Promise<void> {
        void AudioManager.instance.playEffect('sound/clickButton');
        if (!UserData.instance.consumeEnergy(1)) {
            void LayerManager.instance.open(UIID.AddEnergyPopup);
            return;
        }
        await LayerManager.instance.open(UIID.GameLayer, { level });
        LayerManager.instance.close(UIID.LevelLayer);
        LayerManager.instance.close(UIID.HomeLayer);
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
