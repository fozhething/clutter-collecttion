import { _decorator, Component, instantiate, Layers, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import type { ContentConfig, LevelConfig } from '../core/ConfigLoader';
import { Part3Item } from './Part3Item';

const { ccclass } = _decorator;

const BOARD_WIDTH = 720;
const BOARD_HEIGHT = 1560;

/**
 * 棋盘视图：只负责资源加载、摆放物品与上报点击，不做规则判断。
 * 本阶段沿用整图 contain 显示 + 物品节点直接点击，拖拽缩放/遮挡/多边形命中留待第八阶段。
 */
@ccclass('BoardView')
export class BoardView extends Component {
    /** 供 GameLayer.bindUINodes 注入原版 prefab 的节点 */
    public contentRoot: Node | null = null;
    public bgSprite: Sprite | null = null;
    public itemsContainer: Node | null = null;

    private _items: Part3Item[] = [];
    private _contentMap = new Map<string, ContentConfig>();
    private _touchHandlers = new Map<Node, () => void>();
    private _onItemClick: ((item: Part3Item) => void) | null = null;
    private _buildToken = 0;

    private _fallbackRoot: Node | null = null;
    private _fallbackBgSprite: Sprite | null = null;
    private _fallbackItems: Node | null = null;

    public setOnItemClickListener(cb: (item: Part3Item) => void): void {
        this._onItemClick = cb;
    }

    /** 当前仍可点击的棋盘物品（未收集且节点有效） */
    public getActiveItems(): Part3Item[] {
        return this._items.filter((item) => !item.collected && item.node.isValid);
    }

    /** 标记物品已收集并解绑点击；不销毁节点（由 GameLayer 接管飞行动画） */
    public removeItem(item: Part3Item): void {
        if (!item) return;
        item.collected = true;
        this._unbindTouch(item.node);
    }

    /**
     * 按真实关卡配置重建棋盘：记录原始物品配置、加载背景并应用 contain 缩放，再创建全部物品。
     * 加载期间若组件被销毁或已开始新一轮 buildBoard，则丢弃本次结果。
     */
    public async buildBoard(level: LevelConfig): Promise<void> {
        const token = ++this._buildToken;
        const host = this._resolveHost();
        const contentRoot = host.contentRoot;
        const container = host.container;

        this._contentMap = new Map<string, ContentConfig>();
        for (const entry of level.content || []) {
            this._contentMap.set(entry.instanceId, entry);
        }

        this._clearItems(container);

        const bgFrame = await this._loadBackgroundSprite(level.bg);
        if (token !== this._buildToken || !this.isValid) return;

        this._applyBackground(contentRoot, host.bgSprite, bgFrame, level.bgPosX || 0);

        const entries = level.content || [];
        const nodes = await Promise.all(entries.map((entry) => this._createItemNode(entry)));
        if (token !== this._buildToken || !this.isValid) {
            for (const node of nodes) {
                if (node) node.destroy();
            }
            return;
        }

        for (let i = 0; i < entries.length; i++) {
            const node = nodes[i];
            if (!node) continue;
            const comp = this._prepareItemNode(node, entries[i]);
            container.addChild(node);
            node.setSiblingIndex(container.children.length - 1);
            this._bindTouch(node, comp);
            this._items.push(comp);
        }
    }

    /**
     * 把被退回场景的物品按原始配置重新生成到 items 容器末尾并绑定点击。
     * 无原始配置记录时在舞台中部随机位置生成；异步期间若 rebuild/销毁则放弃本次恢复。
     */
    public async returnItemsToBoard(
        items: { instanceId: string; type: string; assetId: string }[]
    ): Promise<void> {
        if (!items || items.length === 0) return;
        const token = this._buildToken;
        const host = this._resolveHost();
        const container = host.container;

        const pending: ContentConfig[] = [];
        for (const entry of items) {
            if (container.getChildByName(entry.instanceId)) {
                console.warn(`[BoardView] returnItemsToBoard 物品节点已存在：${entry.instanceId}`);
                continue;
            }
            const cfg = this._contentMap.get(entry.instanceId);
            if (cfg) {
                pending.push(cfg);
            } else {
                pending.push({
                    instanceId: entry.instanceId,
                    type: entry.type,
                    assetId: entry.assetId,
                    x: Math.round((Math.random() - 0.5) * 440),
                    y: Math.round(-450 + Math.random() * 520),
                    scaleX: 1,
                    scaleY: 1,
                    angle: 0,
                });
            }
        }
        if (pending.length === 0) return;

        const nodes = await Promise.all(pending.map((cfg) => this._createItemNode(cfg)));
        if (token !== this._buildToken || !this.isValid) {
            for (const node of nodes) {
                if (node) node.destroy();
            }
            return;
        }

        for (let i = 0; i < pending.length; i++) {
            const node = nodes[i];
            if (!node) continue;
            const cfg = pending[i];
            if (container.getChildByName(cfg.instanceId)) {
                node.destroy();
                continue;
            }
            const comp = this._prepareItemNode(node, cfg);
            container.addChild(node);
            node.setSiblingIndex(container.children.length - 1);
            this._bindTouch(node, comp);
            this._items.push(comp);
        }
    }

    private _resolveHost(): { contentRoot: Node; bgSprite: Sprite | null; container: Node } {
        let contentRoot = this.contentRoot;
        let container = this.itemsContainer;
        let bgSprite = this.bgSprite;

        if (!contentRoot) {
            const fallback = this._ensureFallbackNodes();
            contentRoot = fallback.root;
            bgSprite = bgSprite || fallback.bgSprite;
            container = container || fallback.container;
        }
        if (!container) {
            container = contentRoot.getChildByName('items');
            if (!container) {
                container = new Node('items');
                container.layer = Layers.Enum.UI_2D;
                contentRoot.addChild(container);
            }
        }
        if (!bgSprite) {
            bgSprite = contentRoot.getComponent(Sprite);
        }
        return { contentRoot, bgSprite, container };
    }

    private _ensureFallbackNodes(): { root: Node; bgSprite: Sprite; container: Node } {
        if (!this._fallbackRoot || !this._fallbackRoot.isValid) {
            const root = new Node('contentRoot');
            root.layer = Layers.Enum.UI_2D;
            root.addComponent(UITransform).setContentSize(BOARD_WIDTH, BOARD_HEIGHT);
            this.node.addChild(root);

            const bg = new Node('bg');
            bg.layer = Layers.Enum.UI_2D;
            bg.addComponent(UITransform).setContentSize(BOARD_WIDTH, BOARD_HEIGHT);
            const sprite = bg.addComponent(Sprite);
            root.addChild(bg);

            const items = new Node('items');
            items.layer = Layers.Enum.UI_2D;
            items.addComponent(UITransform).setContentSize(BOARD_WIDTH, BOARD_HEIGHT);
            root.addChild(items);

            this._fallbackRoot = root;
            this._fallbackBgSprite = sprite;
            this._fallbackItems = items;
        }
        return {
            root: this._fallbackRoot,
            bgSprite: this._fallbackBgSprite!,
            container: this._fallbackItems!,
        };
    }

    private _clearItems(container: Node): void {
        const oldChildren = [...container.children];
        container.removeAllChildren();
        for (const child of oldChildren) {
            child.destroy();
        }
        this._touchHandlers.clear();
        this._items = [];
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

    private _applyBackground(
        contentRoot: Node,
        bgSprite: Sprite | null,
        frame: SpriteFrame | null,
        bgPosX: number
    ): void {
        if (bgSprite) {
            bgSprite.spriteFrame = frame;
        }
        contentRoot.setPosition(bgPosX || 0, 0, 0);

        const width = frame?.originalSize?.width || frame?.rect?.width || 0;
        const height = frame?.originalSize?.height || frame?.rect?.height || 0;
        if (width > 0 && height > 0) {
            const scale = Math.min(BOARD_WIDTH / width, BOARD_HEIGHT / height);
            contentRoot.setScale(scale, scale, 1);
        } else {
            contentRoot.setScale(1, 1, 1);
        }
    }

    private async _createItemNode(entry: ContentConfig): Promise<Node | null> {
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
            return null;
        }
        return node;
    }

    private _prepareItemNode(node: Node, entry: ContentConfig): Part3Item {
        node.name = entry.instanceId;
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(entry.x, entry.y, 0);
        node.setScale(entry.scaleX ?? 1, entry.scaleY ?? 1, 1);
        node.angle = entry.angle ?? 0;

        const part3 = node.getComponent(Part3Item) || node.addComponent(Part3Item);
        part3.init(entry);

        // 原项目物品预制体根节点没有写 UITransform 尺寸，用子树中真实图片尺寸同步，保证根节点可被点击
        const rootTransform = node.getComponent(UITransform) || node.addComponent(UITransform);
        const sizeSource = this._findHitTransform(node);
        if (sizeSource && sizeSource !== rootTransform) {
            rootTransform.setContentSize(sizeSource.contentSize.width, sizeSource.contentSize.height);
        }
        return part3;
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

    private _bindTouch(node: Node, comp: Part3Item): void {
        const handler = () => {
            if (comp.collected) return;
            this._onItemClick?.(comp);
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
