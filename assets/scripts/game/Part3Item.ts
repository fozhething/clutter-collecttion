import { _decorator, Color, Component, PolygonCollider2D, Rect, Sprite, tween, UITransform, Vec2, Vec3 } from 'cc';
import type { ContentConfig } from '../core/ConfigLoader';
import { PolygonHitUtil } from './PolygonHitUtil';

const { ccclass, property } = _decorator;

/**
 * Part3 场景杂物单品组件（挂载在 prefab/type/* 上）
 */
@ccclass('Part3Item')
export class Part3Item extends Component {
    @property(Sprite)
    public itemSprite: Sprite | null = null;

    /** 可选自定义多边形碰撞顶点（局部坐标） */
    public hitPolygon: Vec2[] = [];
    public itemData: ContentConfig | null = null;
    public collected = false;
    public isBlocked = false;

    private _polyTransform: UITransform | null = null;
    private _baseX = 0;

    public init(data: ContentConfig): void {
        this.itemData = data;
        this.collected = false;
        this.isBlocked = false;
        this._baseX = data.x;
        this.node.active = true;
        this.node.setPosition(data.x, data.y, 0);
        this.node.setScale(data.scaleX ?? 1, data.scaleY ?? 1, 1);
        this.node.angle = data.angle ?? 0;
        if (!this.itemSprite) {
            this.itemSprite = this.getComponent(Sprite) || this.getComponentInChildren(Sprite);
        }
        const poly = this.getComponent(PolygonCollider2D) || this.getComponentInChildren(PolygonCollider2D);
        if (poly && poly.points && poly.points.length >= 3) {
            this.hitPolygon = poly.points;
            this._polyTransform = poly.getComponent(UITransform);
        } else {
            this.hitPolygon = [];
            this._polyTransform = null;
        }
    }

    public hitTest(worldPos: Vec3): boolean {
        if (this.collected || !this.node || !this.node.activeInHierarchy) return false;
        const tf = this._polyTransform || this.getComponent(UITransform) || this.itemSprite?.getComponent(UITransform);
        if (!tf) return false;
        return PolygonHitUtil.hitTestNode(worldPos, tf, this.hitPolygon);
    }

    public getWorldRect(): Rect | null {
        if (this.collected || !this.node || !this.node.activeInHierarchy) return null;
        const tf = this._polyTransform || this.getComponent(UITransform) || this.itemSprite?.getComponent(UITransform);
        if (!tf) return null;
        const box = tf.getBoundingBoxToWorld();
        // 适当内缩 14% 边缘，避免透明边距轻微接触就误判遮挡
        const padX = box.width * 0.14;
        const padY = box.height * 0.14;
        return new Rect(
            box.x + padX,
            box.y + padY,
            Math.max(4, box.width - padX * 2),
            Math.max(4, box.height - padY * 2)
        );
    }

    public setBlocked(blocked: boolean): void {
        this.isBlocked = blocked;
        if (this.itemSprite && this.itemSprite.isValid) {
            this.itemSprite.color = blocked ? new Color(170, 170, 170, 255) : new Color(255, 255, 255, 255);
        }
    }

    public playBlockedShake(): void {
        const y = this.node.position.y;
        const x = this._baseX;
        tween(this.node)
            .to(0.04, { position: new Vec3(x - 8, y, 0) })
            .to(0.05, { position: new Vec3(x + 8, y, 0) })
            .to(0.04, { position: new Vec3(x, y, 0) })
            .start();
    }
}
