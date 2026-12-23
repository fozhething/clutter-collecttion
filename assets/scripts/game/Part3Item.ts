import { _decorator, Component, Sprite } from 'cc';
import type { ContentConfig } from '../core/ConfigLoader';

const { ccclass, property } = _decorator;

/**
 * 原项目场景杂物单品组件的最小实现。
 * 仅用于让 assets_bundle 的物品预制体不出现 Missing Script，并初始化基础摆放数据。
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
