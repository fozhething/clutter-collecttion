import { _decorator, Label, ProgressBar } from 'cc';
import { Root } from '../core/Root';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass, property } = _decorator;

const OTHER_BRAND_LOGOS = [
    'img_zjkx',
    'img_wlyn',
    'img_yzcyg',
    'img_kxbxt',
    'img_hjzzz',
    'img_wzsmf',
    'img_btzzz',
    'img_jnysh',
    'img_nxsgj',
];

/**
 * 启动加载界面（绑定 resources/prefab/LoadingLayer.prefab）
 */
@ccclass('LoadingLayer')
export class LoadingLayer extends BaseComp {
    @property(ProgressBar)
    public loadingBar: ProgressBar | null = null;

    private _progressLabel: Label | null = null;

    public override async onAdded(): Promise<void> {
        // 仅显示《疯狂收杂物》主 Logo，隐藏同包其余马甲包 Logo
        const fkszw = this.node.getChildByName('img_fkszw');
        if (fkszw) fkszw.active = true;
        for (const name of OTHER_BRAND_LOGOS) {
            const n = this.node.getChildByName(name);
            if (n) n.active = false;
        }

        if (!this.loadingBar) {
            this.loadingBar = this.node.getChildByName('ProgressBar')?.getComponent(ProgressBar) || null;
        }
        this._progressLabel = this.node.getChildByName('Label')?.getComponent(Label) || null;

        this.setProgress(0.05);
        try {
            await Root.bootstrapGame((ratio) => {
                this.setProgress(ratio);
            });
            this.setProgress(1);
            this.scheduleOnce(() => {
                LayerManager.instance.close(UIID.LoadingLayer);
                LayerManager.instance.open(UIID.HomeLayer);
            }, 0.15);
        } catch (e) {
            console.error('[LoadingLayer] bootstrap failed:', e);
            if (this._progressLabel) {
                this._progressLabel.string = '加载失败，请重试';
            }
        }
    }

    private setProgress(ratio: number): void {
        if (this.loadingBar) {
            this.loadingBar.progress = Math.max(0, Math.min(1, ratio));
        }
    }
}
