import { _decorator, Component, Node, Sprite, tween, Vec3 } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { BasketSlotItem } from './GameModel';

const { ccclass } = _decorator;

/**
 * Part2 暂存篮槽位组件（1:1 绑定 prefab/item/Part2Item.prefab）
 */
@ccclass('Part2Item')
export class Part2Item extends Component {
    private _ndInfo: Node | null = null;
    private _ndAd: Node | null = null;
    private _ndHint: Node | null = null;
    private _iconSprite: Sprite | null = null;
    private _fitScale = 1;

    public itemData: BasketSlotItem | null = null;

    protected onLoad(): void {
        this.ensureRefs();
    }

    private ensureRefs(): void {
        if (this._ndInfo) return;
        this._ndInfo = this.node.getChildByName('ndInfo');
        this._ndAd = this.node.getChildByName('ndAd');
        this._ndHint = this.node.getChildByName('ndHint');
        if (this._ndAd) this._ndAd.active = false;
        if (this._ndHint) this._ndHint.active = false;
        if (this._ndInfo) {
            this._iconSprite = this._ndInfo.getChildByName('img')?.getComponent(Sprite) || null;
        }
    }

    public async setData(data: BasketSlotItem | null, locked = false): Promise<void> {
        this.ensureRefs();
        this.node.active = true;
        this.node.setScale(1, 1, 1);
        if (locked) {
            this.itemData = null;
            if (this._ndInfo) this._ndInfo.active = false;
            if (this._ndAd) this._ndAd.active = true;
            if (this._iconSprite) this._iconSprite.spriteFrame = null;
            return;
        }
        if (this._ndAd) this._ndAd.active = false;
        if (this._ndInfo) this._ndInfo.active = true;
        this.itemData = data;
        if (!data) {
            if (this._iconSprite) this._iconSprite.spriteFrame = null;
            return;
        }
        if (this._iconSprite) {
            for (const bundle of ['assets_bundle', 'assets_items'] as const) {
                try {
                    const sf = await AssetsManager.instance.loadSpriteFrame(bundle, `texture/type/${data.assetId}`);
                    if (this._iconSprite.isValid) {
                        this._iconSprite.spriteFrame = sf;
                        const w = sf.rect.width || sf.originalSize.width || 62;
                        const h = sf.rect.height || sf.originalSize.height || 62;
                        this._fitScale = Math.min(1, 62 / Math.max(w, h, 1));
                        this._iconSprite.node.setScale(this._fitScale, this._fitScale, 1);
                    }
                    break;
                } catch {
                    // try next bundle
                }
            }
        }
    }

    public playPopIn(): void {
        if (!this._iconSprite) return;
        const target = this._iconSprite.node;
        const s = this._fitScale;
        target.setScale(0.3 * s, 0.3 * s, 1);
        tween(target)
            .to(0.15, { scale: new Vec3(1.08 * s, 1.08 * s, 1) })
            .to(0.08, { scale: new Vec3(s, s, 1) })
            .start();
    }
}
