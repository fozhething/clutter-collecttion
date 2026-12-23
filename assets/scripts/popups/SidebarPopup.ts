import { _decorator, Node } from 'cc';
import { PlatformManager } from '../platform/PlatformManager';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

@ccclass('SidebarPopup')
export class SidebarPopup extends BaseComp {
    public override onAdded(): void {
        this.node.on(Node.EventType.TOUCH_END, this.onClickGoSidebar, this);
    }

    public onClickGoSidebar(): void {
        PlatformManager.instance.navigateToSidebar();
        this.closeSelf();
    }
}
