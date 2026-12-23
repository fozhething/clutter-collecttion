import { _decorator, Button, Color, EventTouch, Label, Node, Sprite, UIOpacity, UITransform } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { AudioManager } from '../core/AudioManager';
import { AlbumPhotoConfig, ConfigLoader } from '../core/ConfigLoader';
import { UserData } from '../core/UserData';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 相册系统（1:1 绑定 prefab/layer/AlbumLayer.prefab，支持底部翻页按钮与左右滑动翻页）
 */
@ccclass('AlbumLayer')
export class AlbumLayer extends BaseComp {
    private _themeLabel: Label | null = null;
    private _pageLabel: Label | null = null;
    private _prevBtn: Node | null = null;
    private _nextBtn: Node | null = null;
    private _pageIndex = 0;
    private _pages: AlbumPhotoConfig[][] = [];
    private _touchStartX = 0;
    private static readonly PAGE_SIZE = 6;

    public override onAdded(): void {
        this._themeLabel = this.node.getChildByPath('Content/Book/Theme')?.getComponent(Label) || null;
        const oldStatus = this.node.getChildByPath('Content/Book/Status');
        if (oldStatus) oldStatus.active = false;

        const retryBtn = this.node.getChildByPath('Content/Book/Retry');
        if (retryBtn) retryBtn.active = false;

        const backBtn = this.node.getChildByPath('Content/Back');
        if (backBtn) {
            backBtn.on(Button.EventType.CLICK, this.onClickClose, this);
        }

        const bookNode = this.node.getChildByPath('Content/Book');
        if (bookNode) {
            bookNode.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
                this._touchStartX = e.getUILocation().x;
            });
            bookNode.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                const dx = e.getUILocation().x - this._touchStartX;
                if (dx < -60) this.onClickNextPage();
                else if (dx > 60) this.onClickPrevPage();
            });
        }

        for (let i = 1; i <= 6; i++) {
            const photoBtn = this.node.getChildByPath(`Content/Book/Photo${i}`);
            if (photoBtn) {
                const idx = i - 1;
                photoBtn.on(Node.EventType.TOUCH_END, () => this.onClickPhotoSlot(idx), this);
            }
        }

        this.setupPagination();

        const all = ConfigLoader.albumPhotos;
        this._pages = [];
        for (let i = 0; i < all.length; i += AlbumLayer.PAGE_SIZE) {
            this._pages.push(all.slice(i, i + AlbumLayer.PAGE_SIZE));
        }
        this._pageIndex = 0;
        void this.renderPage();
    }

    private setupPagination(): void {
        const content = this.node.getChildByName('Content') || this.node;
        if (content.getChildByName('ndPagination')) return;

        const bar = new Node('ndPagination');
        bar.addComponent(UITransform).setContentSize(560, 90);
        bar.setPosition(0, -585, 0);
        content.addChild(bar);

        this._prevBtn = this.createPageButton('btnPrev', '上一页', -170, () => this.onClickPrevPage());
        this._nextBtn = this.createPageButton('btnNext', '下一页', 170, () => this.onClickNextPage());
        bar.addChild(this._prevBtn);
        bar.addChild(this._nextBtn);

        const lblNode = new Node('labPage');
        lblNode.addComponent(UITransform).setContentSize(140, 50);
        const lbl = lblNode.addComponent(Label);
        lbl.fontSize = 32;
        lbl.lineHeight = 40;
        lbl.color = new Color(95, 55, 22, 255);
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        bar.addChild(lblNode);
        this._pageLabel = lbl;
    }

    private createPageButton(name: string, text: string, x: number, onClick: () => void): Node {
        const btnNode = new Node(name);
        btnNode.addComponent(UITransform).setContentSize(180, 76);
        btnNode.setPosition(x, 0, 0);

        const sp = btnNode.addComponent(Sprite);
        sp.type = Sprite.Type.SLICED;
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        AssetsManager.instance
            .loadSpriteFrame('assets_bundle', 'texture/main/btn_base04')
            .then((sf) => {
                if (sp.isValid) sp.spriteFrame = sf;
            })
            .catch(() => {});

        const btn = btnNode.addComponent(Button);
        btn.transition = Button.Transition.SCALE;
        btnNode.on(Button.EventType.CLICK, onClick, this);

        const lblNode = new Node('Label');
        lblNode.addComponent(UITransform).setContentSize(160, 50);
        lblNode.setPosition(0, 4, 0);
        const lbl = lblNode.addComponent(Label);
        lbl.string = text;
        lbl.fontSize = 30;
        lbl.lineHeight = 36;
        lbl.color = new Color(95, 55, 22, 255);
        lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
        lbl.verticalAlign = Label.VerticalAlign.CENTER;
        btnNode.addChild(lblNode);

        return btnNode;
    }

    private updatePageButtonState(btnNode: Node | null, enabled: boolean): void {
        if (!btnNode) return;
        const op = btnNode.getComponent(UIOpacity) || btnNode.addComponent(UIOpacity);
        op.opacity = enabled ? 255 : 130;
        const btn = btnNode.getComponent(Button);
        if (btn) btn.interactable = enabled;
    }

    private async renderPage(): Promise<void> {
        const page = this._pages[this._pageIndex] || [];
        if (this._themeLabel && page[0]) {
            this._themeLabel.string = page[0].themeName;
        }
        const totalPages = Math.max(1, this._pages.length);
        if (this._pageLabel) {
            this._pageLabel.string = `${this._pageIndex + 1} / ${totalPages}`;
        }
        this.updatePageButtonState(this._prevBtn, this._pageIndex > 0);
        this.updatePageButtonState(this._nextBtn, this._pageIndex < totalPages - 1);

        const unlocked = UserData.instance.data.unlockedPhotos;

        for (let i = 1; i <= 6; i++) {
            const slotNode = this.node.getChildByPath(`Content/Book/Photo${i}`);
            const cfg = page[i - 1];
            if (!slotNode) continue;
            if (!cfg) {
                slotNode.active = false;
                continue;
            }
            slotNode.active = true;
            const isUnlocked = unlocked.includes(cfg.photoId);
            const lockedNode = slotNode.getChildByName('Locked');
            if (lockedNode) lockedNode.active = !isUnlocked;

            const sp = slotNode.getChildByName('Image')?.getComponent(Sprite) || null;
            if (sp) {
                sp.node.active = isUnlocked;
            }
            if (sp && isUnlocked) {
                for (const [bundle, imgPath] of [
                    ['assets_level', cfg.image],
                    ['assets_bundle', cfg.image],
                    ['assets_bundle', 'texture/album/img_photo'],
                ] as const) {
                    try {
                        const sf = await AssetsManager.instance.loadSpriteFrame(bundle, imgPath);
                        if (!this.isValid || !sp.isValid) return;
                        sp.spriteFrame = sf;
                        const w = sf.rect.width || sf.originalSize.width || 160;
                        const h = sf.rect.height || sf.originalSize.height || 160;
                        const scale = Math.min(1, 150 / Math.max(w, h, 1));
                        sp.node.setScale(scale, scale, 1);
                        break;
                    } catch {
                        // try fallback
                    }
                }
            }
        }
    }

    public onClickPrevPage(): void {
        if (this._pageIndex <= 0) return;
        void AudioManager.instance.playEffect('sound/turnPage');
        this._pageIndex--;
        void this.renderPage();
    }

    public onClickNextPage(): void {
        if (this._pageIndex >= this._pages.length - 1) return;
        void AudioManager.instance.playEffect('sound/turnPage');
        this._pageIndex++;
        void this.renderPage();
    }

    private onClickPhotoSlot(idx: number): void {
        const page = this._pages[this._pageIndex] || [];
        const cfg = page[idx];
        if (!cfg) return;
        if (!UserData.instance.data.unlockedPhotos.includes(cfg.photoId)) {
            void LayerManager.instance.toast(`通关第 ${cfg.level} 关解锁该照片`);
            return;
        }
        void LayerManager.instance.open(UIID.PhotoPopup, cfg);
    }

    public onClickClose(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this.closeSelf();
    }
}
