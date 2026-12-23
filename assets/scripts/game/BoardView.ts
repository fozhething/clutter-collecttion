import { _decorator, Component, instantiate, Layers, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import type { ContentConfig, LevelConfig } from '../core/ConfigLoader';
import { Part3Item } from './Part3Item';

const { ccclass } = _decorator;

const BOARD_WIDTH = 720;
const BOARD_HEIGHT = 1560;

interface ItemNodeResult {
    node: Node | null;
    instanceId: string;
}

/**
 * 棋盘视图：只负责资源加载、摆放物品与上报点击，不做规则判断。
 * 数据由 GameModel/ConfigLoader 提供，这里不持有本局逻辑状态。
 */
@ccclass('BoardView')
export class BoardView extends Component {
    /** 物品点击回调：只上报被点击物品的 instanceId */
    public onItemClick: ((instanceId: string) => void) | null = null;

    private _stage: Node | null = null;
    private _bgNode: Node | null = null;
    private _bgSprite: Sprite | null = null;
    private _itemsRoot: Node | null = null;
    private _touchHandlers = new Map<Node, () => void>();
    private _buildToken = 0;
    /** 当前关卡配置的原始物品信息，供退回场景时按原坐标/缩放/角度还原 */
    private _contentMap = new Map<string, ContentConfig>();

    /** 按 instanceId 移除并销毁单个物品节点 */
    public removeItem(instanceId: string): boolean {
        const items = this._itemsRoot;
        if (!items) return false;
        const node = items.getChildByName(instanceId);
        if (!node) return false;
        this._unbindTouch(node);
        items.removeChild(node);
        node.destroy();
        return true;
    }

    /**
     * 按真实关卡配置重建舞台：先清空旧物品，再异步加载背景与全部物品。
     * 加载期间若组件被销毁或已开始新一轮 buildBoard，则丢弃本次结果。
     */
    public async buildBoard(level: LevelConfig): Promise<void> {
        const token = ++this._buildToken;
        this._ensureStage();
        this._clearItems();

        this._contentMap = new Map<string, ContentConfig>();
        for (const entry of level.content || []) {
            this._contentMap.set(entry.instanceId, entry);
        }

        const bgFrame = await this._loadBackgroundSprite(level.bg);
        if (token !== this._buildToken || !this.isValid) return;

        const entries = level.content || [];
        const results = await Promise.all(entries.map((entry) => this._createItemNode(entry)));
        if (token !== this._buildToken || !this.isValid) {
            // 丢弃过期结果：销毁已创建但尚未挂载的物品节点
            for (const result of results) {
                if (result.node) result.node.destroy();
            }
            return;
        }

        this._applyBackground(bgFrame);

        const items = this._itemsRoot!;
        for (let i = 0; i < results.length; i++) {
            const result = results[i];
            if (!result.node) continue;
            items.addChild(result.node);
            result.node.setSiblingIndex(i);
            this._bindTouch(result.node, result.instanceId);
        }
    }

    /**
     * 把被退回场景的物品（instanceId/type/assetId）按原始配置重新生成到 Items 容器并绑定点击。
     * 异步加载期间若发生新的 buildBoard 或组件销毁，则放弃本次恢复结果。
     */
    public async restoreItems(items: { instanceId: string; type: string; assetId: string }[]): Promise<void> {
        if (!items || items.length === 0) return;
        const token = this._buildToken;
        const pending: ContentConfig[] = [];

        for (const entry of items) {
            const cfg = this._contentMap.get(entry.instanceId);
            if (!cfg) {
                console.warn(`[BoardView] restoreItems 找不到原始配置：${entry.instanceId}`);
                continue;
            }
            if (this._itemsRoot?.getChildByName(entry.instanceId)) {
                console.warn(`[BoardView] restoreItems 物品节点已存在：${entry.instanceId}`);
                continue;
            }
            pending.push(cfg);
        }
        if (pending.length === 0) return;

        const results = await Promise.all(pending.map((cfg) => this._createItemNode(cfg)));
        if (token !== this._buildToken || !this.isValid) {
            for (const result of results) {
                if (result.node) result.node.destroy();
            }
            return;
        }

        const itemsRoot = this._itemsRoot;
        if (!itemsRoot) {
            for (const result of results) {
                if (result.node) result.node.destroy();
            }
            return;
        }

        for (const result of results) {
            if (!result.node) continue;
            if (itemsRoot.getChildByName(result.instanceId)) {
                result.node.destroy();
                continue;
            }
            itemsRoot.addChild(result.node);
            result.node.setSiblingIndex(itemsRoot.children.length - 1);
            this._bindTouch(result.node, result.instanceId);
        }
    }

    private _ensureStage(): void {
        if (this._stage && this._stage.isValid) return;

        const stage = new Node('Stage');
        stage.layer = Layers.Enum.UI_2D;
        stage.addComponent(UITransform).setContentSize(BOARD_WIDTH, BOARD_HEIGHT);
        this.node.addChild(stage);

        const bg = new Node('Bg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform).setContentSize(BOARD_WIDTH, BOARD_HEIGHT);
        const bgSprite = bg.addComponent(Sprite);
        stage.addChild(bg);

        const items = new Node('Items');
        items.layer = Layers.Enum.UI_2D;
        items.addComponent(UITransform).setContentSize(BOARD_WIDTH, BOARD_HEIGHT);
        stage.addChild(items);

        this._stage = stage;
        this._bgNode = bg;
        this._bgSprite = bgSprite;
        this._itemsRoot = items;
    }

    private _clearItems(): void {
        const items = this._itemsRoot;
        if (!items) return;
        const oldChildren = [...items.children];
        items.removeAllChildren();
        for (const child of oldChildren) {
            this._unbindTouch(child);
            child.destroy();
        }
    }

    private async _loadBackgroundSprite(bg: string): Promise<SpriteFrame | null> {
        const attempts: Array<[string, string]> = [
            ['assets_level', `texture/gamebg/${bg}`],
            ['assets_bundle', `texture/bg/bg_${bg}`],
            ['resources', 'texture/bg_start1'],
        ];
        for (const [bundleName, path] of attempts) {
            try {
                const frame = await AssetsManager.instance.loadSpriteFrame(bundleName, path);
                if (frame) return frame;
            } catch {
                // 继续尝试下一个回退来源
            }
        }
        console.warn(`[BoardView] 背景加载失败：${bg}`);
        return null;
    }

    private _applyBackground(frame: SpriteFrame | null): void {
        const stage = this._stage;
        const bgNode = this._bgNode;
        const bgSprite = this._bgSprite;
        if (!stage || !bgNode || !bgSprite) return;

        bgSprite.spriteFrame = frame;
        stage.setPosition(0, 0, 0);

        if (!frame) {
            stage.setScale(1, 1, 1);
            return;
        }

        const width = frame.originalSize?.width || frame.rect?.width || 0;
        const height = frame.originalSize?.height || frame.rect?.height || 0;
        if (width > 0 && height > 0) {
            const bgTransform = bgNode.getComponent(UITransform);
            if (bgTransform) bgTransform.setContentSize(width, height);
            const scale = Math.min(BOARD_WIDTH / width, BOARD_HEIGHT / height);
            stage.setScale(scale, scale, 1);
        } else {
            stage.setScale(1, 1, 1);
        }
    }

    private async _createItemNode(entry: ContentConfig): Promise<ItemNodeResult> {
        let node: Node | null = null;

        for (const bundleName of ['assets_bundle', 'assets_items']) {
            try {
                const prefab = await AssetsManager.instance.loadPrefab(bundleName, `prefab/type/${entry.assetId}`);
                node = instantiate(prefab);
                break;
            } catch {
                // 尝试下一个 Bundle 的预制体
            }
        }

        if (!node) {
            for (const bundleName of ['assets_bundle', 'assets_items']) {
                try {
                    const frame = await AssetsManager.instance.loadSpriteFrame(bundleName, `texture/type/${entry.assetId}`);
                    node = new Node(entry.assetId);
                    const width = frame.originalSize?.width || frame.rect?.width || 0;
                    const height = frame.originalSize?.height || frame.rect?.height || 0;
                    node.addComponent(UITransform).setContentSize(width, height);
                    node.addComponent(Sprite).spriteFrame = frame;
                    break;
                } catch {
                    // 尝试下一个 Bundle 的贴图
                }
            }
        }

        if (!node) {
            console.warn(`[BoardView] 缺少物品资源：${entry.assetId}`);
            return { node: null, instanceId: entry.instanceId };
        }

        this._setupItemNode(node, entry);
        return { node, instanceId: entry.instanceId };
    }

    private _setupItemNode(node: Node, entry: ContentConfig): void {
        node.name = entry.instanceId;
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(entry.x, entry.y, 0);
        node.setScale(entry.scaleX ?? 1, entry.scaleY ?? 1, 1);
        node.angle = entry.angle ?? 0;

        const part3 = node.getComponent(Part3Item);
        if (part3) {
            part3.init(entry);
        }

        // 原项目物品预制体根节点没有写 UITransform 尺寸，用子树中真实图片尺寸同步，保证根节点可被点击
        const rootTransform = node.getComponent(UITransform) || node.addComponent(UITransform);
        const sizeSource = this._findHitTransform(node);
        if (sizeSource && sizeSource !== rootTransform) {
            rootTransform.setContentSize(sizeSource.contentSize.width, sizeSource.contentSize.height);
        }
    }

    /** 优先在子树（子节点）中找第一个有效尺寸的 UITransform，找不到再回退到根节点自身 */
    private _findHitTransform(node: Node): UITransform | null {
        for (const child of node.children) {
            const childTransform = child.getComponent(UITransform);
            if (childTransform && childTransform.contentSize.width > 0 && childTransform.contentSize.height > 0) {
                return childTransform;
            }
            const nested = this._findHitTransform(child);
            if (nested) return nested;
        }
        const own = node.getComponent(UITransform);
        if (own && own.contentSize.width > 0 && own.contentSize.height > 0) {
            return own;
        }
        return null;
    }

    private _bindTouch(node: Node, instanceId: string): void {
        const handler = () => {
            this.onItemClick?.(instanceId);
        };
        node.on(Node.EventType.TOUCH_END, handler, this);
        this._touchHandlers.set(node, handler);
    }

    private _unbindTouch(node: Node): void {
        const handler = this._touchHandlers.get(node);
        if (handler) {
            node.off(Node.EventType.TOUCH_END, handler, this);
            this._touchHandlers.delete(node);
        }
    }
}
