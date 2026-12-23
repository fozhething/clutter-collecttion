import { instantiate, Label, Node, tween, UIOpacity, UITransform, Vec3, Widget } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { BaseComp } from './BaseComp';
import { GameUIConfig, LayerType, UIID } from './GameUIConfig';

export type LayerFactory = () => Node;

/**
 * 全局 UI 分层管理器（LayerUI / LayerPopUp / LayerDialog / LayerNotify）
 */
export class LayerManager {
    private static _instance: LayerManager | null = null;

    private _root: Node | null = null;
    private _layers: Map<LayerType, Node> = new Map();
    private _opened: Map<UIID, Node> = new Map();
    private _loading: Set<UIID> = new Set();
    private _factories: Map<UIID, LayerFactory> = new Map();

    public static get instance(): LayerManager {
        if (!this._instance) {
            this._instance = new LayerManager();
            (globalThis as any).__layerManager = this._instance;
        }
        return this._instance;
    }

    /** 重置内部状态（测试隔离用） */
    public reset(): void {
        this._root = null;
        this._layers.clear();
        this._opened.clear();
        this._loading.clear();
        this._factories.clear();
    }

    public init(canvasNode: Node): void {
        this._root = canvasNode;
        this._layers.clear();
        for (const layerType of [LayerType.UI, LayerType.PopUp, LayerType.Dialog, LayerType.Notify]) {
            let layerNode = canvasNode.getChildByName(layerType);
            if (!layerNode) {
                layerNode = new Node(layerType);
                const tf = layerNode.addComponent(UITransform);
                tf.setContentSize(720, 1560);
                const w = layerNode.addComponent(Widget);
                w.isAlignTop = w.isAlignBottom = w.isAlignLeft = w.isAlignRight = true;
                w.top = w.bottom = w.left = w.right = 0;
                w.alignMode = Widget.AlignMode.ON_WINDOW_RESIZE;
                canvasNode.addChild(layerNode);
            }
            this._layers.set(layerType, layerNode);
        }
    }

    /** 注册“代码构建层”节点工厂（例如本阶段的 GameLayer） */
    public registerFactory(uiId: UIID, factory: LayerFactory): void {
        this._factories.set(uiId, factory);
    }

    public async open(uiId: UIID, params?: any): Promise<Node | null> {
        if (this._opened.has(uiId)) {
            const existing = this._opened.get(uiId)!;
            if (existing.isValid) {
                existing.active = true;
                if (existing.parent) {
                    existing.setSiblingIndex(existing.parent.children.length - 1);
                }
                await existing.getComponent(BaseComp)?.onAdded(params);
                return existing;
            }
            this._opened.delete(uiId);
        }
        if (this._loading.has(uiId)) return null;

        const cfg = GameUIConfig[uiId];
        if (!cfg) {
            console.error('[LayerManager] Unknown UIID:', uiId);
            return null;
        }

        this._loading.add(uiId);
        try {
            const factory = this._factories.get(uiId);
            let node: Node;
            if (factory) {
                node = factory();
            } else {
                const prefab = await AssetsManager.instance.loadPrefab(cfg.bundle, cfg.prefab);
                node = instantiate(prefab);
            }

            const parent = this._layers.get(cfg.layer) || this._root!;
            parent.addChild(node);
            this._opened.set(uiId, node);

            const comp = node.getComponent(BaseComp);
            if (comp) {
                comp.uiId = uiId;
                await comp.onAdded(params);
            }
            return node;
        } catch (e) {
            console.error(`[LayerManager] Failed to open ${uiId}:`, e);
            return null;
        } finally {
            this._loading.delete(uiId);
        }
    }

    public close(uiId: UIID): void {
        const node = this._opened.get(uiId);
        if (!node) return;
        this._opened.delete(uiId);
        if (node.isValid) {
            node.getComponent(BaseComp)?.onRemoved();
            node.destroy();
        }
    }

    public closeAllPopups(): void {
        for (const [id, node] of Array.from(this._opened.entries())) {
            const cfg = GameUIConfig[id];
            if (cfg && (cfg.layer === LayerType.PopUp || cfg.layer === LayerType.Dialog)) {
                if (node.isValid) {
                    node.getComponent(BaseComp)?.onRemoved();
                    node.destroy();
                }
                this._opened.delete(id);
            }
        }
    }

    public async toast(message: string): Promise<void> {
        const parent = this._layers.get(LayerType.Notify) || this._root;
        if (!parent) return;
        try {
            const prefab = await AssetsManager.instance.loadPrefab('resources', 'common/prefab/notify');
            const node = instantiate(prefab);
            parent.addChild(node);
            const lbl = node.getComponentInChildren(Label);
            if (lbl) lbl.string = message;
            node.setPosition(0, 120, 0);
            const opacity = node.getComponent(UIOpacity) || node.addComponent(UIOpacity);
            opacity.opacity = 255;
            tween(node)
                .by(0.8, { position: new Vec3(0, 80, 0) })
                .call(() => {
                    if (node.isValid) node.destroy();
                })
                .start();
        } catch {
            console.log('[Toast]', message);
        }
    }
}
