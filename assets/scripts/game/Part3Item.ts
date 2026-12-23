import { _decorator, Component, Sprite } from 'cc';
import type { ContentConfig } from '../core/ConfigLoader';

const { ccclass, property } = _decorator;

/**
 * 原项目场景杂物单品组件（本阶段仅保留基础摆放与数据初始化，
 * 遮挡判定与多边形命中在第八阶段实现）。
 */
@ccclass('Part3Item')
export class Part3Item extends Component {
    @property(Sprite)
    public itemSprite: Sprite | null = null;

    public itemData: ContentConfig | null = null;
    public collected = false;

    public init(data: ContentConfig): void {
        this.itemData = data;
        this.collected = false;
        this.node.active = true;
        this.node.setPosition(data.x, data.y, 0);
        this.node.setScale(data.scaleX ?? 1, data.scaleY ?? 1, 1);
        this.node.angle = data.angle ?? 0;
        if (!this.itemSprite) {
            this.itemSprite = this.getComponent(Sprite) || this.getComponentInChildren(Sprite);
        }
    }
}
