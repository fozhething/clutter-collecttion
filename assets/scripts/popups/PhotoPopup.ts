import { _decorator, Button, Label, Node, Sprite, UITransform } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { AudioManager } from '../core/AudioManager';
import { AlbumPhotoConfig } from '../core/ConfigLoader';
import { BaseComp } from '../ui/BaseComp';

const { ccclass } = _decorator;

/**
 * 照片详情/获得弹窗（1:1 绑定 popup/PhotoPopup.prefab）
 */
@ccclass('PhotoPopup')
export class PhotoPopup extends BaseComp {
    public override async onAdded(cfg?: AlbumPhotoConfig & { isAcquisition?: boolean }): Promise<void> {
        const isAcq = !!cfg?.isAcquisition;
        const contentNode = this.node.getChildByName('Content');
        const acqNode = this.node.getChildByName('Acquisition');
        if (contentNode) contentNode.active = !isAcq;
        if (acqNode) acqNode.active = isAcq;

        const closeBtn = this.node.getChildByPath('Content/Close');
        if (closeBtn) {
            const btn = closeBtn.getComponent(Button);
            if (btn) closeBtn.on(Button.EventType.CLICK, this.onClickClose, this);
            else closeBtn.on(Node.EventType.TOUCH_END, this.onClickClose, this);
        }
        const confirmBtn = this.node.getChildByPath('Acquisition/Confirm');
        if (confirmBtn) {
            const btn = confirmBtn.getComponent(Button);
            if (btn) confirmBtn.on(Button.EventType.CLICK, this.onClickClose, this);
            else confirmBtn.on(Node.EventType.TOUCH_END, this.onClickClose, this);
        }

        if (!cfg) return;
        const rootPrefix = isAcq ? 'Acquisition' : 'Content';
        const themeLbl = this.node.getChildByPath(`${rootPrefix}/Theme`)?.getComponent(Label);
        if (themeLbl) themeLbl.string = cfg.themeName;
        const hintLbl = this.node.getChildByPath(`${rootPrefix}/Hint`)?.getComponent(Label);
        if (hintLbl) hintLbl.string = `第 ${cfg.level} 关纪念照片`;

        const photoNode = this.node.getChildByPath(`${rootPrefix}/PhotoFrame/Image`);
        const photoSp = photoNode?.getComponent(Sprite) || null;
        if (photoSp && cfg.image) {
            for (const bundle of ['assets_level', 'assets_bundle'] as const) {
                try {
                    const sf = await AssetsManager.instance.loadSpriteFrame(bundle, cfg.image);
                    if (!this.isValid || !photoSp.isValid) return;
                    photoSp.spriteFrame = sf;
                    const frameTf = this.node.getChildByPath(`${rootPrefix}/PhotoFrame`)?.getComponent(UITransform);
                    const maxW = (frameTf?.contentSize.width || 420) * 0.88;
                    const maxH = (frameTf?.contentSize.height || 420) * 0.88;
                    const w = sf.rect.width || sf.originalSize.width || maxW;
                    const h = sf.rect.height || sf.originalSize.height || maxH;
                    const scale = Math.min(1, maxW / Math.max(w, 1), maxH / Math.max(h, 1));
                    photoSp.node.setScale(scale, scale, 1);
                    break;
                } catch {
                    // try next bundle
                }
            }
        }
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
