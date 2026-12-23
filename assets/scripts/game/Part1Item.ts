import { _decorator, Component, Label, Node, Sprite, tween, UITransform, Vec3 } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { ConfigLoader } from '../core/ConfigLoader';
import { ActiveOrderState } from './GameModel';

const { ccclass } = _decorator;

/**
 * Part1 订单槽位组件（1:1 绑定 prefab/item/Part1Item.prefab）
 */
@ccclass('Part1Item')
export class Part1Item extends Component {
    private _ndInfo: Node | null = null;
    private _ndAd: Node | null = null;
    private _btnFull: Node | null = null;
    private _iconSprite: Sprite | null = null;
    private _nameLabel: Label | null = null;
    private _lab1: Label | null = null;
    private _lab2: Label | null = null;
    private _lab3: Label | null = null;
    private _doneMark: Node | null = null;

    public slotIndex = 0;
    public orderState: ActiveOrderState | null = null;

    private ensureRefs(): void {
        if (this._ndInfo) return;
        this._ndInfo = this.node.getChildByName('ndInfo');
        this._ndAd = this.node.getChildByName('ndAd');
        if (this._ndAd) this._ndAd.active = false;

        if (this._ndInfo) {
            this._btnFull = this._ndInfo.getChildByName('btnFull');
            this._iconSprite = this._ndInfo.getChildByName('imgIcon')?.getComponent(Sprite) || null;
            this._nameLabel = this._ndInfo.getChildByName('labName')?.getComponent(Label) || null;
            this._doneMark = this._ndInfo.getChildByName('img01');
            if (this._doneMark) this._doneMark.active = false;

            const labIndex = this._ndInfo.getChildByName('labIndex');
            if (labIndex) labIndex.active = false;

            const ndLab = this._ndInfo.getChildByPath('ndTask/ndLab');
            if (ndLab) {
                this._lab1 = ndLab.getChildByName('lab_1')?.getComponent(Label) || null;
                this._lab2 = ndLab.getChildByName('lab_2')?.getComponent(Label) || null;
                this._lab3 = ndLab.getChildByName('lab_3')?.getComponent(Label) || null;
                if (!this._lab1) {
                    this._lab1 = ndLab.getComponentInChildren(Label);
                }
                if (!this._lab1) {
                    const lblNode = new Node('countLabel');
                    lblNode.addComponent(UITransform).setContentSize(80, 36);
                    this._lab1 = lblNode.addComponent(Label);
                    this._lab1.fontSize = 24;
                    this._lab1.lineHeight = 28;
                    ndLab.addChild(lblNode);
                }
            }
        }
    }

    public setLockedAd(slotIndex: number): void {
        this.ensureRefs();
        this.slotIndex = slotIndex;
        this.orderState = null;
        this.node.active = true;
        this.node.setScale(1, 1, 1);
        if (this._ndInfo) this._ndInfo.active = false;
        if (this._ndAd) this._ndAd.active = true;
    }

    public async setOrder(slotIndex: number, state: ActiveOrderState | null): Promise<void> {
        this.ensureRefs();
        this.slotIndex = slotIndex;
        this.orderState = state;
        if (!state) {
            this.node.active = false;
            return;
        }
        this.node.active = true;
        this.node.setScale(1, 1, 1);
        if (this._ndAd) this._ndAd.active = false;
        if (this._ndInfo) this._ndInfo.active = true;
        if (this._doneMark) this._doneMark.active = false;
        if (this._btnFull) this._btnFull.active = !state.completed;

        const typeCfg = ConfigLoader.getItemType(state.type);
        if (this._nameLabel) {
            this._nameLabel.string = typeCfg?.name || `订单#${state.type}`;
        }
        this.refreshCount();

        if (this._iconSprite && typeCfg?.icon) {
            try {
                const sf = await AssetsManager.instance.loadSpriteFrame(
                    'assets_bundle',
                    `texture/type/${typeCfg.icon}`
                );
                if (this._iconSprite.isValid) {
                    this._iconSprite.spriteFrame = sf;
                }
            } catch {
                // ignore
            }
        }
    }

    public refreshCount(): void {
        if (!this.orderState) return;
        const collected = Math.min(this.orderState.collectedCount, this.orderState.targetCount);
        const total = this.orderState.targetCount;
        if (this._lab1 && this._lab2 && this._lab3) {
            this._lab1.string = String(collected);
            this._lab2.string = '/';
            this._lab3.string = String(total);
        } else if (this._lab1) {
            this._lab1.string = `${collected}/${total}`;
        }
    }

    public playCollectPulse(): void {
        tween(this.node)
            .to(0.08, { scale: new Vec3(1.12, 1.12, 1) })
            .to(0.1, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    public playCompleteAnim(onDone: () => void): void {
        if (this._doneMark) this._doneMark.active = true;
        tween(this.node)
            .to(0.18, { scale: new Vec3(1.15, 1.15, 1) })
            .to(0.18, { scale: new Vec3(0, 0, 1) })
            .call(onDone)
            .start();
    }
}
