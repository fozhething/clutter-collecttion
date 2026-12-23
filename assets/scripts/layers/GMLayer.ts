import { _decorator, EditBox, Node } from 'cc';
import { UserData } from '../core/UserData';
import { GameLayer } from './GameLayer';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 本地调试 GM 面板（1:1 绑定 prefab/layer/GMLayer.prefab）
 */
@ccclass('GMLayer')
export class GMLayer extends BaseComp {
    public override onAdded(): void {
        this.node.getChildByPath('ndTool/btnFinishLevel')?.on(Node.EventType.TOUCH_END, this.onClickInstantWin, this);
        this.node.getChildByPath('ndTool/btnSelectLevel')?.on(Node.EventType.TOUCH_END, this.onClickJumpLevel, this);
        this.node.getChildByPath('ndTool/btnShow')?.on(Node.EventType.TOUCH_END, this.onClickAddEnergy, this);
        this.node.getChildByPath('ndStatistic/btnShow')?.on(Node.EventType.TOUCH_END, this.onClickClose, this);
    }

    public onClickAddEnergy(): void {
        UserData.instance.addEnergy(5);
        void LayerManager.instance.toast('GM: 体力 +5');
    }

    public onClickJumpLevel(): void {
        const eb = this.node.getChildByPath('ndTool/EditBox')?.getComponent(EditBox);
        const lv = Math.max(1, Math.min(315, parseInt(eb?.string || '1', 10) || 1));
        this.closeSelf();
        LayerManager.instance.close(UIID.HomeLayer);
        LayerManager.instance.close(UIID.LevelLayer);
        void LayerManager.instance.open(UIID.GameLayer, { level: lv });
    }

    public onClickInstantWin(): void {
        const gm = GameLayer.current;
        if (!gm) {
            void LayerManager.instance.toast('当前不在关卡中');
            return;
        }
        if (gm.debugInstantWin()) {
            this.closeSelf();
        }
    }

    public onClickClose(): void {
        this.closeSelf();
    }
}
