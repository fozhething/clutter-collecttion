import {
    _decorator,
    Component,
    EventMouse,
    EventTouch,
    instantiate,
    Layers,
    Node,
    ScrollView,
    Sprite,
    SpriteFrame,
    UITransform,
    Vec2,
    Vec3,
} from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { AudioManager } from '../core/AudioManager';
import type { ContentConfig, LevelConfig } from '../core/ConfigLoader';
import { Part3Item } from './Part3Item';

const { ccclass } = _decorator;

const BOARD_WIDTH = 720;
const BOARD_HEIGHT = 1560;

/**
 * Part3 杂物场景画板（原版交互）：支持单指拖拽、双指缩放、鼠标滚轮、
 * 边界钳制、遮挡判定与多边形/矩形精确点击命中。
 */
@ccclass('BoardView')
export class BoardView extends Component {
    public contentRoot: Node | null = null;
    public bgSprite: Sprite | null = null;
    public itemsContainer: Node | null = null;

    public minScale = 1.0;
    public maxScale = 2.2;

    private _items: Part3Item[] = [];
    private _onItemClicked: ((item: Part3Item) => void) | null = null;
    private _isDragging = false;
    private _touchMoved = false;
    private _touchStartPos = new Vec2();
    private _lastPinchDist = 0;
    private _interactionGuard: (() => boolean) | null = null;
    private _buildToken = 0;
    private _inputBound = false;

    private _fallbackRoot: Node | null = null;
    private _fallbackBgSprite: Sprite | null = null;
    private _fallbackItems: Node | null = null;

    protected onLoad(): void {
        if (this._inputBound) return;
        this._inputBound = true;
        // 禁用预制体自带的 ScrollView，避免拦截 BoardView 的拖拽/缩放/点击事件
        const sv = this.getComponent(ScrollView);
        if (sv) sv.enabled = false;

        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
        this.node.on(Node.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
    }

    protected onDestroy(): void {
        this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
        this.node.off(Node.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
    }

    /** 交互守卫：返回 true 时禁用拖拽/缩放/点击 */
    public setInteractionGuard(guard: (() => boolean) | null): void {
        this._interactionGuard = guard;
    }

    public setOnItemClickListener(cb: (item: Part3Item) => void): void {
        this._onItemClicked = cb;
    }

    public getActiveItems(): Part3Item[] {
        return this._items.filter((item) => !!item && !item.collected && !!item.node && item.node.isValid);
    }

    public removeItem(item: Part3Item): void {
        if (!item) return;
        item.collected = true;
        item.setBlocked(false);
        this.refreshOcclusionState();
    }

    public async buildBoard(level: LevelConfig): Promise<void> {
        const token = ++this._buildToken;
        const host = this._resolveHost();
        const contentRoot = host.contentRoot;
        const container = host.container;

        contentRoot.setPosition(level.bgPosX || 0, 0, 0);
        contentRoot.setScale(1, 1, 1);

        this._clearItems(container);

        const bgFrame = await this._loadBackgroundSprite(level.bg);
        if (token !== this._buildToken || !this.isValid) return;
        if (host.bgSprite) {
            host.bgSprite.spriteFrame = bgFrame;
        }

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
            const comp = this._initItemNode(node, entries[i]);
            container.addChild(node);
            this._items.push(comp);
        }
        this.refreshOcclusionState();
    }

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
                continue;
            }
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
        if (pending.length === 0) return;

        const nodes = await Promise.all(pending.map((data) => this._createItemNode(data)));
        if (token !== this._buildToken || !this.isValid) {
            for (const node of nodes) {
                if (node) node.destroy();
            }
            return;
        }

        for (let i = 0; i < pending.length; i++) {
            const node = nodes[i];
            if (!node) continue;
            const data = pending[i];
            if (container.getChildByName(data.instanceId)) {
                node.destroy();
                continue;
            }
            const comp = this._initItemNode(node, data);
            container.addChild(node);
            this._items.push(comp);
        }
        this.refreshOcclusionState();
    }

    public refreshOcclusionState(): void {
        const rects = this._items.map((item) => (item ? item.getWorldRect() : null));
        for (let i = 0; i < this._items.length; i++) {
            const item = this._items[i];
            if (!item) continue;
            const rectA = rects[i];
            if (!rectA || item.collected) {
                if (item.node && item.node.isValid) item.setBlocked(false);
                continue;
            }
            const areaA = rectA.width * rectA.height;
            let covered = false;
            for (let j = i + 1; j < this._items.length; j++) {
                const other = this._items[j];
                const rectB = rects[j];
                if (!rectB || !other || other.collected) continue;
                const ix = Math.max(0, Math.min(rectA.xMax, rectB.xMax) - Math.max(rectA.xMin, rectB.xMin));
                const iy = Math.max(0, Math.min(rectA.yMax, rectB.yMax) - Math.max(rectA.yMin, rectB.yMin));
                if (ix > 0 && iy > 0) {
                    const areaB = rectB.width * rectB.height;
                    if (ix * iy >= 0.08 * Math.min(areaA, areaB)) {
                        covered = true;
                        break;
                    }
                }
            }
            item.setBlocked(covered);
        }
    }

    public clampRootPosition(root: Node): void {
        const s = root.scale.x;
        const rootTf = root.getComponent(UITransform);
        const viewTf = this.node.getComponent(UITransform);
        const imgW = rootTf?.contentSize.width || 1440;
        const imgH = rootTf?.contentSize.height || 1560;
        const viewW = viewTf?.contentSize.width || 720;
        const viewH = viewTf?.contentSize.height || 1560;

        const maxX = Math.max(0, (imgW * s - viewW) * 0.5);
        const maxY = Math.max(0, (imgH * s - viewH) * 0.5);
        const p = root.position;
        const cx = Math.max(-maxX, Math.min(maxX, p.x)) || 0;
        const cy = Math.max(-maxY, Math.min(maxY, p.y)) || 0;
        if (cx !== p.x || cy !== p.y) {
            root.setPosition(cx, cy, 0);
        }
    }

    private _resolveHost(): { contentRoot: Node; container: Node; bgSprite: Sprite | null } {
        let contentRoot = this.contentRoot;
        let container = this.itemsContainer;
        let bgSprite = this.bgSprite;

        if (!contentRoot) {
            const fallback = this._ensureFallbackNodes();
            contentRoot = fallback.root;
            bgSprite = bgSprite || fallback.bgSprite;
            container = container || fallback.container;
        } else if (!container) {
            container = contentRoot;
        }
        if (!bgSprite) {
            bgSprite = contentRoot.getComponent(Sprite);
        }
        return { contentRoot, container: container!, bgSprite };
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

    private _initItemNode(node: Node, data: ContentConfig): Part3Item {
        node.name = data.instanceId;
        node.layer = Layers.Enum.UI_2D;
        const comp = node.getComponent(Part3Item) || node.addComponent(Part3Item);
        comp.init(data);
        return comp;
    }

    private _isLocked(): boolean {
        return !!this._interactionGuard?.() || !this.isValid;
    }

    private onTouchStart(event: EventTouch): void {
        if (this._isLocked()) return;
        const touches = event.getTouches();
        if (!touches || touches.length === 0) return;
        if (touches.length === 1) {
            this._isDragging = true;
            this._touchMoved = false;
            const p = touches[0].getUILocation();
            this._touchStartPos = new Vec2(p.x, p.y);
        } else if (touches.length >= 2) {
            this._isDragging = false;
            this._touchMoved = true;
            const p0 = touches[0].getUILocation();
            const p1 = touches[1].getUILocation();
            this._lastPinchDist = Vec2.distance(p0, p1);
        }
    }

    private onTouchMove(event: EventTouch): void {
        if (this._isLocked()) return;
        const root = this.contentRoot || this.node;
        const touches = event.getTouches();
        if (!touches || touches.length === 0) return;

        if (touches.length >= 2) {
            const p0 = touches[0].getUILocation();
            const p1 = touches[1].getUILocation();
            const dist = Vec2.distance(p0, p1);
            if (this._lastPinchDist > 0) {
                const factor = dist / this._lastPinchDist;
                const nextScale = Math.max(this.minScale, Math.min(this.maxScale, root.scale.x * factor));
                root.setScale(nextScale, nextScale, 1);
                this.clampRootPosition(root);
            }
            this._lastPinchDist = dist;
            this._touchMoved = true;
            return;
        }

        if (this._isDragging && touches.length === 1) {
            const delta = touches[0].getUIDelta();
            const cur = touches[0].getUILocation();
            if (Vec2.distance(cur, this._touchStartPos) > 10) {
                this._touchMoved = true;
            }
            if (this._touchMoved) {
                const pos = root.position;
                root.setPosition(pos.x + delta.x, pos.y + delta.y, 0);
                this.clampRootPosition(root);
            }
        }
    }

    private onTouchEnd(event: EventTouch): void {
        const touches = event.getTouches() || [];
        if (!this._touchMoved && touches.length <= 1 && !this._isLocked()) {
            const ui = event.getUILocation();
            this.handleTap(new Vec3(ui.x, ui.y, 0));
        }
        if (touches.length <= 1) {
            this._isDragging = false;
            this._lastPinchDist = 0;
        }
    }

    private onTouchCancel(): void {
        this._isDragging = false;
        this._touchMoved = false;
        this._lastPinchDist = 0;
    }

    private onMouseWheel(event: EventMouse): void {
        if (this._isLocked()) return;
        const root = this.contentRoot || this.node;
        const step = event.getScrollY() > 0 ? 1.08 : 0.92;
        const nextScale = Math.max(this.minScale, Math.min(this.maxScale, root.scale.x * step));
        root.setScale(nextScale, nextScale, 1);
        this.clampRootPosition(root);
    }

    private handleTap(worldPos: Vec3): void {
        // 从最上层（数组末尾）向下检测点击命中，若被上层遮挡则抖动提示并禁止拾取
        for (let i = this._items.length - 1; i >= 0; i--) {
            const item = this._items[i];
            if (!item || item.collected || !item.node || !item.node.isValid) continue;
            if (item.hitTest(worldPos)) {
                if (item.isBlocked) {
                    item.playBlockedShake();
                    void AudioManager.instance.playEffect('sound/clickError');
                    return;
                }
                this._onItemClicked?.(item);
                return;
            }
        }
    }
}
