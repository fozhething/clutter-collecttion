import { _decorator, Button, Color, Graphics, Label, Layers, Node, UITransform } from 'cc';
import { AudioManager } from '../core/AudioManager';
import { ConfigLoader, LevelConfig } from '../core/ConfigLoader';
import { EventManager, GameEvent } from '../core/EventManager';
import { UserData } from '../core/UserData';
import { AnalyticsMock } from '../platform/AnalyticsMock';
import { ClickResult, GameModel } from '../game/GameModel';
import { BoardView } from '../game/BoardView';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 720;
const DESIGN_HEIGHT = 1560;

/** StatusLabel 颜色语义：普通提示 / 错误 / 成功 */
type StatusTone = 'normal' | 'error' | 'success';

/**
 * 关卡入口与界面层：
 * enterLevel → ConfigLoader.loadLevel → GameModel.initLevel → 刷新标题/订单/篮子 → BoardView.buildBoard。
 * 配置数据由 ConfigLoader 读取后传给 GameModel；本局可变状态只由 GameModel 持有。
 */
@ccclass('GameLayer')
export class GameLayer extends BaseComp {
    public static current: GameLayer | null = null;

    private readonly _model = new GameModel();
    private _boardView: BoardView | null = null;
    private _titleLabel: Label | null = null;
    private _timeLabel: Label | null = null;
    private _orderLabel: Label | null = null;
    private _basketTitleLabel: Label | null = null;
    private _statusLabel: Label | null = null;
    private _basketRoot: Node | null = null;
    private _enterToken = 0;
    private _currentConfig: LevelConfig | null = null;
    private _fillBasketTipShown = false;
    private _lastDisplayedSecond = -1;

    protected onLoad(): void {
        this._buildStaticUI();
    }

    public async onAdded(params?: { level?: number }): Promise<void> {
        GameLayer.current = this;
        EventManager.instance.on(GameEvent.LEVEL_RESTART, this._onRestartRequested, this);
        const levelId = params?.level ?? 1;
        try {
            await this.enterLevel(levelId);
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            this._setStatus(`初始化失败：${message}`, 'error');
            console.error(`[GameLayer] ${message}`);
        }
    }

    public override onRemoved(): void {
        if (GameLayer.current === this) {
            GameLayer.current = null;
        }
        super.onRemoved();
        // 页面关闭后使所有未完成的 enterLevel 请求过期，避免旧结果写回
        this._enterToken++;
        EventManager.instance.off(GameEvent.LEVEL_RESTART, this._onRestartRequested, this);
    }

    protected override onDestroy(): void {
        EventManager.instance.off(GameEvent.LEVEL_RESTART, this._onRestartRequested, this);
        super.onDestroy();
    }

    protected update(dt: number): void {
        this._model.tick(dt);
        this._refreshTimeLabel();
    }

    public setPaused(paused: boolean): void {
        this._model.isPaused = paused;
    }

    public getStarTimes(): { threeStarTime: number; twoStarTime: number } {
        return {
            threeStarTime: this._model.threeStarTime,
            twoStarTime: this._model.twoStarTime,
        };
    }

    public getCurrentLevel(): number {
        return this._model.levelId;
    }

    public reviveFromFail(): boolean {
        const returned = this._model.revive();
        if (returned.length === 0 && this._model.status !== 'playing') return false;
        void this._boardView?.restoreItems(returned);
        this._refreshLevelUI();
        this._setStatus('已复活，暂存篮物品已退回场景', 'normal');
        return true;
    }

    public clearBasketToBoard(): boolean {
        const returned = this._model.clearBasketToBoard();
        if (returned.length === 0) return false;
        void this._boardView?.restoreItems(returned);
        this._refreshLevelUI();
        this._setStatus('暂存篮已清空，物品已退回场景', 'normal');
        return true;
    }

    public restartLevel(): Promise<void> {
        return this.enterLevel(this._model.levelId);
    }

    private _onRestartRequested(): void {
        void this.enterLevel(this._model.levelId);
    }

    /**
     * 切换 / 重新进入指定关卡。
     * 加载期间记录最新请求序号，只有最新一次请求才允许刷新界面，避免旧数据覆盖新画面。
     */
    public async enterLevel(levelId: number): Promise<void> {
        const token = ++this._enterToken;
        this._setStatus(`正在进入第 ${levelId} 关…`, 'normal');

        let config: LevelConfig;
        try {
            config = await ConfigLoader.loadLevel(levelId);
        } catch (err) {
            if (token !== this._enterToken) return;
            const message = err instanceof Error ? err.message : String(err);
            this._setStatus(`关卡加载失败（levelId=${levelId}）：${message}`, 'error');
            console.error(`[GameLayer] ${message}`);
            return;
        }

        // 已有更新的切关请求，丢弃这次过期结果
        if (token !== this._enterToken) return;

        this._currentConfig = config;
        this._model.initLevel(config);
        this._fillBasketTipShown = false;
        this._refreshTimeLabel(true);
        this._refreshLevelUI();
        if (this._boardView) {
            try {
                await this._boardView.buildBoard(config);
            } catch (err) {
                if (token !== this._enterToken) return;
                const message = err instanceof Error ? err.message : String(err);
                this._setStatus(`关卡加载失败（levelId=${levelId}）：${message}`, 'error');
                console.error(`[GameLayer] ${message}`);
                return;
            }
        }
        // 等待资源加载期间可能已发起更新的切关请求或组件被销毁，过期结果直接丢弃
        if (token !== this._enterToken || !this.isValid) return;
        this._setStatus('', 'normal');
        console.log(
            `[GameLayer] 已进入第 ${config.levelId} 关「${config.levelName}」，订单 ${config.orders.length} 条，物品 ${config.content.length} 个`
        );

        AnalyticsMock.trackStartLevel(config.levelId);

        if (config.levelId === 1 && !UserData.instance.data.guideCompleted) {
            void LayerManager.instance.open(UIID.Guide);
        } else if (config.levelId === 2 && !UserData.instance.data.level2TipShown) {
            UserData.instance.data.level2TipShown = true;
            UserData.instance.save();
            void LayerManager.instance.open(UIID.Level2TipPopup);
        }
    }

    private _buildStaticUI(): void {
        const root = this.node;

        const bg = new Node('Background');
        bg.layer = Layers.Enum.UI_2D;
        const bgTransform = bg.addComponent(UITransform);
        bgTransform.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
        const bgGraphics = bg.addComponent(Graphics);
        bgGraphics.fillColor = new Color(248, 243, 234, 255);
        bgGraphics.rect(-DESIGN_WIDTH / 2, -DESIGN_HEIGHT / 2, DESIGN_WIDTH, DESIGN_HEIGHT);
        bgGraphics.fill();
        root.addChild(bg);

        this._titleLabel = this._createLabel(root, 'TitleLabel', '', 46, new Color(72, 52, 36, 255), 0, 660, 660, 70);
        this._timeLabel = this._createLabel(root, 'TimeLabel', '00:00', 28, new Color(72, 52, 36, 255), 270, 660, 140, 50);
        this._orderLabel = this._createLabel(root, 'OrderLabel', '', 32, new Color(96, 72, 50, 255), 0, 570, 680, 60);

        this._createButton(
            root,
            '返回首页',
            -280,
            470,
            () => {
                void AudioManager.instance.playEffect('sound/clickButton');
                this.closeSelf();
                void LayerManager.instance.open(UIID.HomeLayer);
            },
            180,
            64
        );

        this._createButton(
            root,
            '设置',
            280,
            470,
            () => {
                void AudioManager.instance.playEffect('sound/clickButton');
                this._model.isPaused = true;
                void LayerManager.instance.open(UIID.SetPopup, { inGame: true });
            },
            160,
            64
        );

        const boardNode = new Node('Board');
        boardNode.layer = Layers.Enum.UI_2D;
        boardNode.setPosition(0, 0, 0);
        const boardTransform = boardNode.addComponent(UITransform);
        boardTransform.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
        root.addChild(boardNode);
        this._boardView = boardNode.addComponent(BoardView);
        this._boardView.onItemClick = (instanceId) => this._handleItemClick(instanceId);

        this._basketTitleLabel = this._createLabel(root, 'BasketTitleLabel', '暂存篮：0/0', 30, new Color(96, 72, 50, 255), 0, -540, 500, 50);

        const basketRoot = new Node('BasketRoot');
        basketRoot.layer = Layers.Enum.UI_2D;
        basketRoot.setPosition(0, -640, 0);
        const basketTransform = basketRoot.addComponent(UITransform);
        basketTransform.setContentSize(680, 100);
        root.addChild(basketRoot);
        this._basketRoot = basketRoot;

        this._statusLabel = this._createLabel(root, 'StatusLabel', '', 24, new Color(120, 110, 100, 255), 0, -730, 680, 40);
    }

    private _refreshTimeLabel(force = false): void {
        if (!this._timeLabel) return;
        const seconds = Math.floor(this._model.elapsedSeconds);
        if (!force && seconds === this._lastDisplayedSecond) return;
        this._lastDisplayedSecond = seconds;
        const m = String(Math.floor(seconds / 60)).padStart(2, '0');
        const s = String(seconds % 60).padStart(2, '0');
        this._timeLabel.string = `${m}:${s}`;
    }

    private _refreshLevelUI(): void {
        const model = this._model;
        if (this._titleLabel) {
            this._titleLabel.string = `第 ${model.levelId} 关：${model.levelName}`;
        }

        const activeOrders = model.getActiveOrders();
        if (this._orderLabel) {
            this._orderLabel.string =
                activeOrders.length > 0
                    ? `当前订单：${activeOrders
                          .map((order) => `${ConfigLoader.getItemTypeName(order.type)} ${order.collectedCount}/${order.targetCount}`)
                          .join('  |  ')}`
                    : '当前订单：无';
        }

        this._refreshBasket();
    }

    private _refreshBasket(): void {
        const model = this._model;
        const basketRoot = this._basketRoot;
        if (!basketRoot) return;

        if (this._basketTitleLabel) {
            this._basketTitleLabel.string = `暂存篮：${model.basketItems.length}/${model.basketCapacity}`;
        }

        const oldChildren = [...basketRoot.children];
        basketRoot.removeAllChildren();
        for (const child of oldChildren) {
            child.destroy();
        }

        const slotHeight = 80;
        const gap = 12;
        const availableWidth = 680;
        const capacity = Math.max(0, model.basketCapacity);
        if (capacity === 0) return;

        const slotWidth = Math.min(160, Math.floor((availableWidth - (capacity - 1) * gap) / capacity));
        const totalWidth = capacity * slotWidth + (capacity - 1) * gap;
        const startX = -totalWidth / 2 + slotWidth / 2;

        for (let i = 0; i < capacity; i++) {
            const slot = new Node(`BasketSlot_${i}`);
            slot.layer = Layers.Enum.UI_2D;
            slot.setPosition(startX + i * (slotWidth + gap), 0, 0);
            const slotTransform = slot.addComponent(UITransform);
            slotTransform.setContentSize(slotWidth, slotHeight);

            const graphics = slot.addComponent(Graphics);
            graphics.fillColor = new Color(255, 252, 245, 255);
            graphics.roundRect(-slotWidth / 2, -slotHeight / 2, slotWidth, slotHeight, 16);
            graphics.fill();
            graphics.strokeColor = new Color(190, 170, 140, 255);
            graphics.lineWidth = 3;
            graphics.roundRect(-slotWidth / 2, -slotHeight / 2, slotWidth, slotHeight, 16);
            graphics.stroke();

            basketRoot.addChild(slot);

            const item = model.basketItems[i];
            const text = item ? ConfigLoader.getItemTypeName(item.type) : '空';
            const color = item ? new Color(72, 52, 36, 255) : new Color(160, 155, 145, 255);
            this._createLabel(slot, 'SlotLabel', text, 28, color, 0, 0, slotWidth - 16, slotHeight - 10);
        }
    }

    private _createLabel(
        parent: Node,
        name: string,
        text: string,
        fontSize: number,
        color: Color,
        x: number,
        y: number,
        width: number,
        height: number
    ): Label {
        const node = new Node(name);
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(x, y, 0);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, height);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 8;
        label.color = color;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        parent.addChild(node);
        return label;
    }

    private _createButton(
        parent: Node,
        text: string,
        x: number,
        y: number,
        onClick: () => void,
        width = 160,
        height = 64
    ): Node {
        const node = new Node(`Button_${text}`);
        node.layer = Layers.Enum.UI_2D;
        node.setPosition(x, y, 0);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, height);

        const graphics = node.addComponent(Graphics);
        graphics.fillColor = new Color(86, 140, 210, 255);
        graphics.roundRect(-width / 2, -height / 2, width, height, 16);
        graphics.fill();

        const button = node.addComponent(Button);
        button.transition = Button.Transition.SCALE;
        button.zoomScale = 0.94;
        button.target = node;
        node.on(Button.EventType.CLICK, onClick, this);

        this._createLabel(node, 'Label', text, 28, new Color(255, 255, 255, 255), 0, 0, width, height);
        parent.addChild(node);
        return node;
    }

    /** 物品节点点击入口：转交模型判定，同步移除节点、刷新界面并提示结果 */
    private _handleItemClick(instanceId: string): void {
        const result = this._model.clickItem(instanceId);
        // 无效点击（状态不允许或物品不存在）静默忽略，不改界面
        if (result.item === null) return;

        AudioManager.instance.vibrateShort();

        if (this._boardView) {
            this._boardView.removeItem(instanceId);
        }
        this._refreshLevelUI();

        // 按点击结果播放对应音效
        if (result.status === 'fail') {
            void AudioManager.instance.playEffect('sound/clickError');
        } else if (result.target === 'order') {
            void AudioManager.instance.playEffect('sound/clickRight1');
            if (result.completedOrderTypes.length > 0) {
                void AudioManager.instance.playEffect('sound/clickRight1_end');
            }
        } else if (result.target === 'basket') {
            void AudioManager.instance.playEffect('sound/itemFallBox');
        }

        // 暂存篮快满提示（每次进关只提示一次）
        if (
            result.target === 'basket' &&
            !this._fillBasketTipShown &&
            this._model.basketCapacity > 1 &&
            this._model.basketItems.length === this._model.basketCapacity - 1
        ) {
            this._fillBasketTipShown = true;
            void LayerManager.instance.open(UIID.FillBasketTipPopup);
        }

        if (result.status === 'win') {
            this._settleWin();
        } else if (result.status === 'fail') {
            EventManager.instance.emit(GameEvent.LEVEL_FAIL, 'basket_full');
            AnalyticsMock.trackFinishLevel(
                this._model.levelId,
                false,
                0,
                Math.floor(this._model.elapsedSeconds)
            );
            void LayerManager.instance.open(UIID.FailPopup, { level: this._model.levelId });
        }

        this._updateClickStatus(result);
        console.log(`[GameLayer] 点击物品 ${instanceId}，去向 ${result.target}，状态 ${result.status}`);
    }

    /** 按点击结果设置 StatusLabel 文案与颜色（胜利/失败优先于订单完成） */
    private _updateClickStatus(result: ClickResult): void {
        if (result.status === 'win') {
            this._setStatus('通关成功！', 'success');
            return;
        }
        if (result.status === 'fail') {
            this._setStatus('暂存篮已满，挑战失败', 'error');
            return;
        }
        if (result.completedOrderTypes.length > 0) {
            const names = result.completedOrderTypes.map((type) => ConfigLoader.getItemTypeName(type)).join('、');
            this._setStatus(`订单完成：${names}`, 'success');
            return;
        }
        if (!result.item) return;
        if (result.target === 'order') {
            this._setStatus(`已交付：${ConfigLoader.getItemTypeName(result.item.type)}`, 'normal');
            return;
        }
        if (result.target === 'basket') {
            this._setStatus(
                `已暂存：${ConfigLoader.getItemTypeName(result.item.type)}（${this._model.basketItems.length}/${this._model.basketCapacity}）`,
                'normal'
            );
        }
    }

    /** 结算胜利（物品点击通关与 GM 直接通关共用） */
    private _settleWin(): void {
        const levelId = this._model.levelId;
        const stars = this._model.calculateStars();
        const elapsed = Math.floor(this._model.elapsedSeconds);
        EventManager.instance.emit(GameEvent.LEVEL_WIN, levelId, stars, elapsed);
        UserData.instance.recordLevelWin(levelId, stars, elapsed);
        const photo = ConfigLoader.albumPhotos.find((p) => p.level === levelId);
        if (photo) UserData.instance.unlockPhoto(photo.photoId);
        void AudioManager.instance.playEffect('sound/congratulations');
        AnalyticsMock.trackFinishLevel(levelId, true, stars, elapsed);
        void LayerManager.instance.open(UIID.WinPopup, {
            level: levelId,
            stars,
            elapsed,
            bg: this._currentConfig?.bg,
        });
    }

    /** GM 直接通关：失败时返回 false；成功后刷新界面、结算并打开 WinPopup */
    public debugInstantWin(): boolean {
        if (!this._model.forceWin()) return false;
        this._refreshLevelUI();
        this._settleWin();
        this._setStatus('通关成功！', 'success');
        return true;
    }

    private _setStatus(text: string, tone: StatusTone): void {
        if (!this._statusLabel) return;
        this._statusLabel.string = text;
        if (tone === 'error') {
            this._statusLabel.color = new Color(180, 60, 50, 255);
        } else if (tone === 'success') {
            this._statusLabel.color = new Color(60, 140, 80, 255);
        } else {
            this._statusLabel.color = new Color(120, 110, 100, 255);
        }
    }
}
