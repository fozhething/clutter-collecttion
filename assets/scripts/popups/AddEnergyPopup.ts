import { _decorator, Label, Node } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { UserData } from '../core/UserData';
import { AnalyticsMock } from '../platform/AnalyticsMock';
import { PlatformManager } from '../platform/PlatformManager';
import { BaseComp } from '../ui/BaseComp';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

@ccclass('AddEnergyPopup')
export class AddEnergyPopup extends BaseComp {
    public override onAdded(): void {
        const title = this.node.getChildByName('title')?.getComponent(Label);
        if (title) {
            title.string = `当前体力 ${UserData.instance.data.energy}/${UserData.instance.data.maxEnergy}\n点击观看激励视频补充 +2 体力`;
        }
        this.node.on(Node.EventType.TOUCH_END, this.onClickWatchAd, this);
    }

    public async onClickWatchAd(): Promise<void> {
        void AudioManager.instance.playEffect('sound/clickButton');
        const ok = await PlatformManager.instance.showRewardedVideoAd('add_energy');
        AnalyticsMock.trackAdClick('add_energy', ok);
        if (!ok) {
            void LayerManager.instance.toast('广告未完整观看');
            this.closeSelf();
            return;
        }
        UserData.instance.addEnergy(2);
        void LayerManager.instance.toast('获得 2 点体力！');
        this.closeSelf();
    }
}
