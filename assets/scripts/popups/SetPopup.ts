import { _decorator, BlockInputEvents, Button, Color, Graphics, Label, Node, Slider, Sprite, UITransform } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { EventManager, GameEvent } from '../core/EventManager';
import { UserData } from '../core/UserData';
import { GameLayer } from '../layers/GameLayer';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 设置弹窗（1:1 绑定 popup/SetPopup.prefab，自动切换 ndGame / ndCommon）
 */
@ccclass('SetPopup')
export class SetPopup extends BaseComp {
    private _inGame = false;
    private _panelPrefix = 'ndCommon';

    public override onAdded(params?: { inGame?: boolean }): void {
        if (!this.node.getComponent(BlockInputEvents)) {
            this.node.addComponent(BlockInputEvents);
        }
        if (!this.node.getChildByName('ndBackdrop')) {
            const bg = new Node('ndBackdrop');
            bg.addComponent(UITransform).setContentSize(900, 1800);
            const g = bg.addComponent(Graphics);
            g.fillColor = new Color(0, 0, 0, 150);
            g.rect(-450, -900, 900, 1800);
            g.fill();
            this.node.insertChild(bg, 0);
        }

        this._inGame = !!params?.inGame;
        const ndGame = this.node.getChildByName('ndGame');
        const ndCommon = this.node.getChildByName('ndCommon');
        if (ndGame) ndGame.active = this._inGame;
        if (ndCommon) ndCommon.active = !this._inGame;
        this._panelPrefix = this._inGame ? 'ndGame' : 'ndCommon';

        const energyAct = this.node.getChildByPath(`${this._panelPrefix}/ndEnergyAct`);
        if (energyAct) energyAct.active = false;

        const verLbl = this.node.getChildByPath(`${this._panelPrefix}/labVersion`)?.getComponent(Label);
        if (verLbl) verLbl.string = '0.2.23';
        const uidLbl = this.node.getChildByPath(`${this._panelPrefix}/labUserID`)?.getComponent(Label);
        if (uidLbl) uidLbl.string = 'ID: offline';

        this.bindClick(`${this._panelPrefix}/btnClose`, this.onClickClose);
        this.bindClick(`${this._panelPrefix}/ndVibrate/btnVibrate`, this.onToggleVibrate);

        const musicSlider = this.node.getChildByPath(`${this._panelPrefix}/ndMusic/sliderMusic`)?.getComponent(Slider);
        if (musicSlider) {
            musicSlider.node.on(
                'slide',
                () => {
                    const p = musicSlider.progress;
                    UserData.instance.updateSetting('musicVolume', p);
                    AudioManager.instance.syncMusicState();
                    this.updateSliderFill(musicSlider.node, p);
                },
                this
            );
        }
        const effectSlider = this.node.getChildByPath(`${this._panelPrefix}/ndEffect/sliderEffect`)?.getComponent(Slider);
        if (effectSlider) {
            effectSlider.node.on(
                'slide',
                () => {
                    const p = effectSlider.progress;
                    UserData.instance.updateSetting('effectVolume', p);
                    this.updateSliderFill(effectSlider.node, p);
                },
                this
            );
        }

        if (this._inGame) {
            this.bindClick('ndGame/btnHome', this.onClickBackHome);
            this.bindClick('ndGame/btnContinue', this.onClickClose);
            this.bindClick('ndGame/btnRestart', this.onClickRestart);
        }

        this.syncVisualState();
    }

    private syncVisualState(): void {
        const s = UserData.instance.data.settings;
        const vibClose = this.node.getChildByPath(`${this._panelPrefix}/ndVibrate/btnVibrate/imgClose`);
        const vibOpen = this.node.getChildByPath(`${this._panelPrefix}/ndVibrate/btnVibrate/imgOpen`);
        if (vibClose) vibClose.active = !s.vibrate;
        if (vibOpen) vibOpen.active = !!s.vibrate;

        const musicVol = s.musicVolume ?? (s.music ? 1 : 0);
        const musicSlider = this.node.getChildByPath(`${this._panelPrefix}/ndMusic/sliderMusic`)?.getComponent(Slider);
        if (musicSlider) {
            musicSlider.progress = musicVol;
            this.updateSliderFill(musicSlider.node, musicVol);
        }

        const effectVol = s.effectVolume ?? (s.effect ? 1 : 0);
        const effectSlider = this.node.getChildByPath(`${this._panelPrefix}/ndEffect/sliderEffect`)?.getComponent(Slider);
        if (effectSlider) {
            effectSlider.progress = effectVol;
            this.updateSliderFill(effectSlider.node, effectVol);
        }
    }

    private updateSliderFill(sliderNode: Node, progress: number): void {
        const fillSp = sliderNode.getChildByName('Fill')?.getComponent(Sprite);
        if (fillSp) {
            fillSp.fillRange = progress <= 0.02 ? 0 : 0.13 + 0.74 * progress;
        }
    }

    private bindClick(path: string, handler: () => void): void {
        const n = this.node.getChildByPath(path);
        if (!n) return;
        const btn = n.getComponent(Button);
        if (btn) n.on(Button.EventType.CLICK, handler, this);
        else n.on(Node.EventType.TOUCH_END, handler, this);
    }

    public onToggleVibrate(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        const cur = UserData.instance.data.settings.vibrate;
        UserData.instance.updateSetting('vibrate', !cur);
        if (!cur) AudioManager.instance.vibrateShort();
        this.syncVisualState();
    }

    public onClickRestart(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        if (!UserData.instance.consumeEnergy(1)) {
            void LayerManager.instance.open(UIID.AddEnergyPopup);
            return;
        }
        GameLayer.current?.setPaused(false);
        this.closeSelf();
        EventManager.instance.emit(GameEvent.LEVEL_RESTART);
    }

    public onClickBackHome(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        GameLayer.current?.setPaused(false);
        this.closeSelf();
        LayerManager.instance.close(UIID.GameLayer);
        void LayerManager.instance.open(UIID.HomeLayer);
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        GameLayer.current?.setPaused(false);
        this.closeSelf();
    }
}
