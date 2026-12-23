import { _decorator, Button, Label, Node } from 'cc';
import { EventManager, GameEvent } from '../core/EventManager';
import { UserData } from '../core/UserData';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

const OTHER_BRAND_LOGOS = [
    'img_zjkx',
    'img_wlyn',
    'img_yzcyg',
    'img_kxbxt',
    'img_hjzzz',
    'img_wzsmf',
    'img_btzzz',
    'img_jnysh',
    'img_nxsgj',
];

/**
 * 主界面（绑定 assets_bundle/prefab/layer/HomeLayer.prefab）
 */
@ccclass('HomeLayer')
export class HomeLayer extends BaseComp {
    private _energyLabel: Label | null = null;
    private _energyTimeLabel: Label | null = null;
    private _levelLabel: Label | null = null;
    private _energyActNode: Node | null = null;
    private _albumUnreadNode: Node | null = null;
    private _uiBound = false;

    public override onAdded(): void {
        const fkszw = this.node.getChildByName('img_fkszw');
        if (fkszw) fkszw.active = true;
        for (const name of OTHER_BRAND_LOGOS) {
            const n = this.node.getChildByName(name);
            if (n) n.active = false;
        }

        this._energyLabel = this.node.getChildByPath('ndTop/ndEnergy/labEnergy')?.getComponent(Label) || null;
        this._energyTimeLabel = this.node.getChildByPath('ndTop/ndEnergy/labTime')?.getComponent(Label) || null;
        this._levelLabel = this.node.getChildByName('labLevel')?.getComponent(Label) || null;
        this._energyActNode = this.node.getChildByName('ndEnergyAct');
        if (this._energyActNode) this._energyActNode.active = false;

        this._albumUnreadNode = this.node.getChildByPath('btnAlbum/AlbumUnread');

        const newLevelBadge = this.node.getChildByPath('btnMoreLevel/ndNewLevel');
        if (newLevelBadge) newLevelBadge.active = true;

        const playHint = this.node.getChildByPath('ndTop/ndPlayHint');
        if (playHint) playHint.active = false;

        const btnFeedback = this.node.getChildByPath('ndTop/btnFeedback');
        if (btnFeedback) btnFeedback.active = false;

        if (!this._uiBound) {
            this._uiBound = true;
            this.bindClick('btnStart', this.onClickStartGame);
            this.bindClick('btnMoreLevel', this.onClickLevelSelect);
            this.bindClick('btnAlbum', this.onClickAlbum);
            this.bindClick('btnRank', this.onClickRank);
            this.bindClick('ndTop/btnSet', this.onClickSettings);
            this.bindClick('ndTop/btnSidebar', this.onClickSidebar);
            this.bindClick('ndTop/btnShare', this.onClickShare);
            this.bindClick('ndTop/ndEnergy', this.onClickAddEnergy);
        }

        this.refreshUI();
        EventManager.instance.on(GameEvent.ENERGY_CHANGED, this.refreshUI, this);
        EventManager.instance.on(GameEvent.LEVEL_PROGRESS_CHANGED, this.refreshUI, this);
        EventManager.instance.on(GameEvent.ALBUM_PHOTO_UNLOCKED, this.refreshUI, this);
    }

    public override onRemoved(): void {
        super.onRemoved();
    }

    private bindClick(path: string, handler: () => void): void {
        const n = this.node.getChildByPath(path);
        if (!n) return;
        const btn = n.getComponent(Button);
        if (btn) {
            n.on(Button.EventType.CLICK, handler, this);
        } else {
            n.on(Node.EventType.TOUCH_END, handler, this);
        }
    }

    private refreshUI(): void {
        const ud = UserData.instance;
        ud.refreshEnergyRecovery();
        if (this._energyLabel) {
            this._energyLabel.string = `${ud.data.energy}`;
        }
        if (this._energyTimeLabel) {
            this._energyTimeLabel.string = ud.data.energy >= ud.data.maxEnergy ? '已满' : '';
        }
        if (this._levelLabel) {
            this._levelLabel.string = `第 ${ud.data.currentLevel} 关`;
        }
        if (this._albumUnreadNode) {
            this._albumUnreadNode.active = ud.data.unlockedPhotos.length > 0;
        }
    }

    public async onClickStartGame(): Promise<void> {
        const level = UserData.instance.data.currentLevel;
        await LayerManager.instance.open(UIID.GameLayer, { level });
        LayerManager.instance.close(UIID.HomeLayer);
    }

    public onClickLevelSelect(): void {
        void LayerManager.instance.open(UIID.LevelLayer);
    }

    public onClickAlbum(): void {
        void LayerManager.instance.toast('暂未开放');
    }

    public onClickRank(): void {
        void LayerManager.instance.toast('暂未开放');
    }

    public onClickSettings(): void {
        void LayerManager.instance.toast('暂未开放');
    }

    public onClickAddEnergy(): void {
        void LayerManager.instance.toast('暂未开放');
    }

    public onClickSidebar(): void {
        void LayerManager.instance.toast('暂未开放');
    }

    public onClickShare(): void {
        void LayerManager.instance.toast('暂未开放');
    }
}
