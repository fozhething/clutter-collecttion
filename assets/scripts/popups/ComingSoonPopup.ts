import { _decorator } from 'cc';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

@ccclass('ComingSoonPopup')
export class ComingSoonPopup extends BaseComp {
    public onClickClose(): void {
        this.closeSelf();
    }
}
