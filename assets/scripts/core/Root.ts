import { _decorator, Component, ResolutionPolicy, screen, view } from 'cc';
import { AssetsManager } from './AssetsManager';
import { AudioManager } from './AudioManager';
import { ConfigLoader } from './ConfigLoader';
import { EventManager, GameEvent } from './EventManager';
import { UserData } from './UserData';
import { PlatformManager } from '../platform/PlatformManager';
import { LayerManager } from '../ui/LayerManager';
import { UIID } from '../ui/GameUIConfig';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 720;
const DESIGN_HEIGHT = 1560;

/**
 * 场景入口脚本（挂载在 main.scene 的 Canvas 节点上）
 */
@ccclass('Root')
export class Root extends Component {
    protected onLoad(): void {
        this._applyResolution();
        view.on('canvas-resize', this._applyResolution, this);
    }

    protected onDestroy(): void {
        view.off('canvas-resize', this._applyResolution, this);
        EventManager.instance.targetOff(this);
    }

    protected async start(): Promise<void> {
        // 1. 初始化平台（非微信环境自动降级为 Mock）
        PlatformManager.instance.configure({ mockMode: !PlatformManager.instance.isWechat });

        // 2. 初始化存档与音频节点
        UserData.instance.load();
        AudioManager.instance.init(this.node);
        EventManager.instance.on(GameEvent.SETTING_CHANGED, this._onSettingChanged, this);

        // 3. 初始化 UI 分层管理器（GameLayer 由 LayerManager 按 GameUIConfig 加载原版预制体）
        LayerManager.instance.init(this.node);
        await LayerManager.instance.open(UIID.LoadingLayer);
    }

    private _onSettingChanged(): void {
        AudioManager.instance.syncMusicState();
    }

    private _applyResolution(): void {
        const size = screen.windowSize;
        if (!size || size.width <= 0 || size.height <= 0) {
            view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, ResolutionPolicy.SHOW_ALL);
            return;
        }
        const aspect = size.width / size.height;
        const designAspect = DESIGN_WIDTH / DESIGN_HEIGHT;
        if (aspect > 0.62) {
            // 横屏或较宽的桌面浏览器窗口：等比完整展示竖屏画面
            view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, ResolutionPolicy.SHOW_ALL);
        } else if (aspect > designAspect) {
            view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, ResolutionPolicy.FIXED_HEIGHT);
        } else {
            view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, ResolutionPolicy.FIXED_WIDTH);
        }
    }

    /** 预加载核心 Bundle 并加载配置，供 LoadingLayer 驱动进度 */
    public static async bootstrapGame(onProgress?: (ratio: number) => void): Promise<void> {
        await AssetsManager.instance.preloadCoreBundles((ratio) => onProgress?.(ratio * 0.7));
        await ConfigLoader.loadAll();
        onProgress?.(1.0);
        void AudioManager.instance.playMusic('sound/background');
    }
}
