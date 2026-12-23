import { _decorator, Button, Node } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { EventManager, GameEvent } from '../core/EventManager';
import { GameLayer } from '../layers/GameLayer';
import { AnalyticsMock } from '../platform/AnalyticsMock';
import { PlatformManager } from '../platform/PlatformManager';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 失败弹窗（1:1 绑定 popup/FailPopup.prefab）
 */
@ccclass('FailPopup')
export class FailPopup extends BaseComp {
    public override onAdded(): void {
        const energyAct = this.node.getChildByPath('imgBg/ndEnergyAct');
        if (energyAct) energyAct.active = false;

        this.bindClick('imgBg/ndBtn/btnExtra', this.onClickRevive);
        this.bindClick('imgBg/ndBtn/btnRestart', this.onClickRestart);
        this.bindClick('imgBg/btnExit', this.onClickHome);
    }

    private bindClick(path: string, handler: () => void): void {
        const n = this.node.getChildByPath(path);
        if (!n) return;
        const btn = n.getComponent(Button);
        if (btn) n.on(Button.EventType.CLICK, handler, this);
        else n.on(Node.EventType.TOUCH_END, handler, this);
    }

    public async onClickRevive(): Promise<void> {
        void AudioManager.instance.playEffect('sound/clickButton');
        const ok = await PlatformManager.instance.showRewardedVideoAd('level_revive');
        AnalyticsMock.trackAdClick('level_revive', ok);
        if (!ok) {
            void LayerManager.instance.toast('广告未完整观看，无法复活');
            return;
        }
        const revived = GameLayer.current?.reviveFromFail();
        if (revived) this.closeSelf();
    }

    public onClickRestart(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
        EventManager.instance.emit(GameEvent.LEVEL_RESTART);
    }

    public onClickHome(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
        LayerManager.instance.close(UIID.GameLayer);
        void LayerManager.instance.open(UIID.HomeLayer);
    }
}
