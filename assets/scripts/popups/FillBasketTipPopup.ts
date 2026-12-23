import { _decorator, Node } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { GameLayer } from '../layers/GameLayer';
import { AnalyticsMock } from '../platform/AnalyticsMock';
import { PlatformManager } from '../platform/PlatformManager';
import { BaseComp } from '../ui/BaseComp';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 暂存篮快满提示弹窗（1:1 绑定 popup/FillBasketTipPopup.prefab）
 */
@ccclass('FillBasketTipPopup')
export class FillBasketTipPopup extends BaseComp {
    public override onAdded(): void {
        this.node.getChildByPath('imgBg/btnExit')?.on(Node.EventType.TOUCH_END, this.onClickClose, this);
        this.node.getChildByPath('imgBg/btnSure')?.on(Node.EventType.TOUCH_END, this.onClickClearBasket, this);
    }

    public async onClickClearBasket(): Promise<void> {
        void AudioManager.instance.playEffect('sound/clickButton');
        const ok = await PlatformManager.instance.showRewardedVideoAd('fill_basket_clear');
        AnalyticsMock.trackAdClick('fill_basket_clear', ok);
        if (!ok) {
            void LayerManager.instance.toast('广告未完整观看');
            return;
        }
        GameLayer.current?.clearBasketToBoard();
        this.closeSelf();
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
