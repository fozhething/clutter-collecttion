import { _decorator, Node } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

@ccclass('FirstPromptPopup')
export class FirstPromptPopup extends BaseComp {
    public override onAdded(): void {
        this.node.getChildByPath('imgBg/btnExit')?.on(Node.EventType.TOUCH_END, this.onClickClose, this);
        this.node.getChildByPath('imgBg/btnSure')?.on(Node.EventType.TOUCH_END, this.onClickClose, this);
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
