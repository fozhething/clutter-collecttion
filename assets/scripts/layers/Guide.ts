import { _decorator, Node } from 'cc';
import { UserData } from '../core/UserData';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

/**
 * 新手引导遮罩层（1:1 绑定 prefab/layer/Guide.prefab）
 */
@ccclass('Guide')
export class Guide extends BaseComp {
    public override onAdded(): void {
        // 原预制体 TouchNode 默认 active=false 且 spbg 上挂载了 BlockInputEvents，
        // 需同时监听 OverlayNode/spbg 与 TouchNode 的点击，确保玩家点击任意位置可推进并关闭引导
        const spbg = this.node.getChildByPath('OverlayNode/spbg');
        const touchNode = this.node.getChildByPath('OverlayNode/TouchNode');
        if (spbg) {
            spbg.on(Node.EventType.TOUCH_END, this.onClickNext, this);
        }
        if (touchNode) {
            touchNode.active = true;
            touchNode.on(Node.EventType.TOUCH_END, this.onClickNext, this);
        }
        this.node.on(Node.EventType.TOUCH_END, this.onClickNext, this);
    }

    public onClickNext(): void {
        UserData.instance.data.guideCompleted = true;
        UserData.instance.save();
        this.closeSelf();
    }
}
