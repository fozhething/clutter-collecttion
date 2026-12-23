import { _decorator, Component } from 'cc';
import { EventManager } from '../core/EventManager';
import { UIID } from './GameUIConfig';

const { ccclass } = _decorator;

/**
 * UI 视图基类
 */
@ccclass('BaseComp')
export class BaseComp extends Component {
    public uiId: UIID | null = null;

    public onAdded(params?: any): void | Promise<void> {
        // 子类重写以接收打开参数
    }

    public onRemoved(): void {
        EventManager.instance.targetOff(this);
    }

    protected onDestroy(): void {
        EventManager.instance.targetOff(this);
    }

    public closeSelf(): void {
        if (this.uiId) {
            const mgr = (globalThis as any).__layerManager;
            mgr?.close(this.uiId);
        } else {
            this.node.destroy();
        }
    }
}
