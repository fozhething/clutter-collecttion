import { _decorator, Button, Label, Node } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { EventManager, GameEvent } from '../core/EventManager';
import { UserData } from '../core/UserData';
import { PlatformManager } from '../platform/PlatformManager';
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
    private _gmAutoOpened = false;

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
        this.schedule(this.refreshUI, 1);
        EventManager.instance.on(GameEvent.ENERGY_CHANGED, this.refreshUI, this);
        EventManager.instance.on(GameEvent.LEVEL_PROGRESS_CHANGED, this.refreshUI, this);
        EventManager.instance.on(GameEvent.ALBUM_PHOTO_UNLOCKED, this.refreshUI, this);
        PlatformManager.instance.showBannerAd();

        const loc = (globalThis as any).location;
        const search = loc && typeof loc.search === 'string' ? loc.search : '';
        const urlFlag = /[?&]gm=1(&|$)/.test(search);
        if (urlFlag && !this._gmAutoOpened) {
            this._gmAutoOpened = true;
            this.scheduleOnce(() => {
                if (this.isValid) void LayerManager.instance.open(UIID.GMLayer);
            }, 0.05);
        }
    }

    public override onRemoved(): void {
        super.onRemoved();
        this.unschedule(this.refreshUI);
        PlatformManager.instance.hideBannerAd();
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
            if (ud.data.energy >= ud.data.maxEnergy) {
                this._energyTimeLabel.string = '已满';
            } else {
                const now = Math.floor(Date.now() / 1000);
                const elapsed = Math.max(0, now - ud.data.lastEnergyRecoverTime);
                const remain = Math.max(0, UserData.ENERGY_RECOVER_SECONDS - (elapsed % UserData.ENERGY_RECOVER_SECONDS));
                const m = String(Math.floor(remain / 60)).padStart(2, '0');
                const s = String(remain % 60).padStart(2, '0');
                this._energyTimeLabel.string = `${m}:${s}`;
            }
        }
        if (this._levelLabel) {
            this._levelLabel.string = `第 ${ud.data.currentLevel} 关`;
        }
        if (this._albumUnreadNode) {
            this._albumUnreadNode.active = ud.data.unlockedPhotos.length > 0;
        }
    }

    public async onClickStartGame(): Promise<void> {
        void AudioManager.instance.playEffect('sound/clickButton');
        if (!UserData.instance.consumeEnergy(1)) {
            void LayerManager.instance.open(UIID.AddEnergyPopup);
            return;
        }
        const level = UserData.instance.data.currentLevel;
        await LayerManager.instance.open(UIID.GameLayer, { level });
        LayerManager.instance.close(UIID.HomeLayer);
    }

    public onClickLevelSelect(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void LayerManager.instance.open(UIID.LevelLayer);
    }

    public onClickAlbum(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void LayerManager.instance.open(UIID.AlbumLayer);
    }

    public onClickRank(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void LayerManager.instance.open(UIID.RankPopup);
    }

    public onClickSettings(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void LayerManager.instance.open(UIID.SetPopup, { inGame: false });
    }

    public onClickAddEnergy(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void LayerManager.instance.open(UIID.AddEnergyPopup);
    }

    public onClickSidebar(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void LayerManager.instance.open(UIID.SidebarPopup);
    }

    public onClickShare(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        void PlatformManager.instance.shareAppMessage();
    }
}
