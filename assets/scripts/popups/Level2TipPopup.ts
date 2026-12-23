import { _decorator, Node } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

@ccclass('Level2TipPopup')
export class Level2TipPopup extends BaseComp {
    public override onAdded(): void {
        this.node.getChildByPath('BG/btn_sure')?.on(Node.EventType.TOUCH_END, this.onClickClose, this);
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
