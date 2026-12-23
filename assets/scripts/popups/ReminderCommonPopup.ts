import { _decorator, Label } from 'cc';
import { BaseComp } from '../ui/BaseComp';

const { ccclass, property } = _decorator;

@ccclass('ReminderCommonPopup')
export class ReminderCommonPopup extends BaseComp {
    @property(Label)
    public contentLabel: Label | null = null;

    public override onAdded(params?: { message?: string }): void {
        if (this.contentLabel && params?.message) {
            this.contentLabel.string = params.message;
        }
    }

    public onClickClose(): void {
        this.closeSelf();
    }
}
