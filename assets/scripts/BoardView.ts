import { _decorator, Color, Component, Graphics, instantiate, Label, Layers, Node, Prefab, UITransform } from 'cc';
import type { ContentConfig } from './ConfigLoader';

const { ccclass } = _decorator;

/**
 * 棋盘视图：只负责把配置里的物品摆到棋盘上。
 * 数据由 GameModel/配置提供，这里不持有本局逻辑状态。
 */
@ccclass('BoardView')
export class BoardView extends Component {
    private static readonly ITEM_SIZE = 150;

    private static readonly TYPE_COLORS: Record<string, Color> = {
        pencil: new Color(255, 214, 102, 255),
        eraser: new Color(255, 160, 170, 255),
        ruler: new Color(140, 200, 255, 255),
        candy: new Color(255, 140, 200, 255),
        cookie: new Color(232, 186, 120, 255),
        juice: new Color(150, 220, 160, 255),
    };

    /** 物品点击回调：只上报被点击物品的 instanceId，不做规则判断 */
    public onItemClick: ((instanceId: string) => void) | null = null;

    private _itemPrefab: Prefab | null = null;
    private _itemClickHandlers = new Map<Node, () => void>();

    /** 由 GameLayer 在预加载预制体后传入 */
    public init(itemPrefab: Prefab): void {
        this._itemPrefab = itemPrefab;
    }

    /** 按 instanceId 移除并销毁单个物品节点 */
    public removeItem(instanceId: string): boolean {
        const node = this.node.getChildByName(instanceId);
        if (!node) {
            return false;
        }
        this._unbindItemClick(node);
        this.node.removeChild(node);
        node.destroy();
        return true;
    }

    /**
     * 清理旧物品节点并按配置实例化新节点。
     * 相同外观的物品也分别 instantiate，拥有独立节点实例。
     */
    public buildBoard(content: ContentConfig[]): void {
        this._clearItems();

        if (!this._itemPrefab) {
            throw new Error('[BoardView] 物品预制体尚未加载，无法生成棋盘');
        }

        const entries = content || [];
        for (let i = 0; i < entries.length; i++) {
            const node = this._createItemNode(entries[i]);
            this.node.addChild(node);
            // 配置中靠后的物品显示在上层
            node.setSiblingIndex(i);
        }
    }

    private _clearItems(): void {
        const oldChildren = [...this.node.children];
        this.node.removeAllChildren();
        for (const child of oldChildren) {
            this._unbindItemClick(child);
            child.destroy();
        }
    }

    private _unbindItemClick(node: Node): void {
        const handler = this._itemClickHandlers.get(node);
        if (handler) {
            node.off(Node.EventType.TOUCH_END, handler, this);
            this._itemClickHandlers.delete(node);
        }
    }

    private _createItemNode(entry: ContentConfig): Node {
        const node = instantiate(this._itemPrefab!);
        node.name = entry.instanceId;
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(entry.x ?? 0, entry.y ?? 0, 0);
        node.setScale(entry.scaleX ?? 1, entry.scaleY ?? 1, 1);
        node.angle = entry.angle ?? 0;

        const size = BoardView.ITEM_SIZE;
        const graphics = node.addComponent(Graphics);
        const fill = BoardView.TYPE_COLORS[entry.type] || new Color(205, 205, 205, 255);
        graphics.fillColor = fill;
        graphics.roundRect(-size / 2, -size / 2, size, size, 18);
        graphics.fill();
        graphics.strokeColor = new Color(80, 66, 52, 255);
        graphics.lineWidth = 3;
        graphics.roundRect(-size / 2, -size / 2, size, size, 18);
        graphics.stroke();

        const labelNode = new Node('label');
        labelNode.layer = Layers.Enum.UI_2D;
        const transform = labelNode.addComponent(UITransform);
        transform.setContentSize(size - 16, 60);
        const label = labelNode.addComponent(Label);
        label.string = entry.assetId;
        label.fontSize = 26;
        label.lineHeight = 32;
        label.color = new Color(60, 45, 30, 255);
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        node.addChild(labelNode);

        const instanceId = entry.instanceId;
        const handleTouchEnd = () => {
            this.onItemClick?.(instanceId);
        };
        node.on(Node.EventType.TOUCH_END, handleTouchEnd, this);
        this._itemClickHandlers.set(node, handleTouchEnd);

        return node;
    }
}
