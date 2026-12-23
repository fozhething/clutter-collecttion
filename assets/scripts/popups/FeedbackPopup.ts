import { _decorator, Node } from 'cc';
import { BaseComp } from '../ui/BaseComp';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

@ccclass('FeedbackPopup')
export class FeedbackPopup extends BaseComp {
    public override onAdded(): void {
        this.node.on(Node.EventType.TOUCH_END, this.onClickClose, this);
    }

    public onClickSubmit(): void {
        void LayerManager.instance.toast('感谢您的反馈（单机离线模式已记录）');
        this.closeSelf();
    }

    public onClickClose(): void {
        this.closeSelf();
    }
}
