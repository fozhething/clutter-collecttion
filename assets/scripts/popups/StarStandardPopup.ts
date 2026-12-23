import { _decorator, Label, Node } from 'cc';
import { GameLayer } from '../layers/GameLayer';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

@ccclass('StarStandardPopup')
export class StarStandardPopup extends BaseComp {
    public override onAdded(): void {
        const times = GameLayer.current?.getStarTimes() ?? { threeStarTime: 90, twoStarTime: 150 };
        const title = this.node.getChildByName('title')?.getComponent(Label);
        if (title) {
            title.string = `三星：≤ ${times.threeStarTime} 秒 | 二星：≤ ${times.twoStarTime} 秒 | 一星：通关`;
        }
        this.node.on(Node.EventType.TOUCH_END, this.onClickClose, this);
    }

    public onClickClose(): void {
        this.closeSelf();
    }
}
