import { _decorator, Button, instantiate, Label, Node, Sprite, UIOpacity, Vec3 } from 'cc';
import { AssetsManager } from '../core/AssetsManager';
import { AudioManager } from '../core/AudioManager';
import { ConfigLoader, LevelConfig } from '../core/ConfigLoader';
import { EventManager, GameEvent } from '../core/EventManager';
import { UserData } from '../core/UserData';
import { BoardView } from '../game/BoardView';
import { BasketSlotItem, GameModel } from '../game/GameModel';
import { Part1Item } from '../game/Part1Item';
import { Part2Item } from '../game/Part2Item';
import { Part3Item } from '../game/Part3Item';
import { ProjectileUtil } from '../game/ProjectileUtil';
import { AnalyticsMock } from '../platform/AnalyticsMock';
import { PlatformManager } from '../platform/PlatformManager';
import { BaseComp } from '../ui/BaseComp';
import { UIID } from '../ui/GameUIConfig';
import { LayerManager } from '../ui/LayerManager';

const { ccclass } = _decorator;

/**
 * 核心玩法主界面（1:1 绑定 assets_bundle/prefab/layer/GameLayer.prefab）
 * 仅协调流程与演出；规则在 GameModel，节点操作在 BoardView/Part1Item/Part2Item。
 */
@ccclass('GameLayer')
export class GameLayer extends BaseComp {
    public static current: GameLayer | null = null;

    private readonly _model = new GameModel();
    private _levelTitleLabel: Label | null = null;
    private _orderSlots: Part1Item[] = [];
    private _basketSlots: Part2Item[] = [];
    private _boardView: BoardView | null = null;
    private _flyLayer: Node | null = null;
    private _uiOpacity: UIOpacity | null = null;
    private _levelToPlay = 1;
    private _fillBasketTipShown = false;
    private _uiBound = false;
    private _enterToken = 0;

    public override async onAdded(params?: { level?: number }): Promise<void> {
        const uiOpacity = this.node.getComponent(UIOpacity) || this.node.addComponent(UIOpacity);
        this._uiOpacity = uiOpacity;
        uiOpacity.opacity = 0;

        this._levelToPlay = params?.level ?? UserData.instance.data.currentLevel ?? 1;
        this._fillBasketTipShown = false;
        GameLayer.current = this;
        this.registerEvents();
        this.bindUINodes();
        this._flyLayer?.removeAllChildren();
        await this.setupSlots();
        if (!this.isValid) return;

        this._boardView?.setOnItemClickListener((item) => this.onSceneItemClicked(item));

        await this.enterLevel(this._levelToPlay);
        if (!this.isValid) return;
        if (this._model.levelConfig) {
            uiOpacity.opacity = 255;
        }
    }

    public override onRemoved(): void {
        if (GameLayer.current === this) {
            GameLayer.current = null;
        }
        this.unregisterEvents();
        super.onRemoved();
        this._enterToken++;
    }

    protected override onDestroy(): void {
        this.unregisterEvents();
        super.onDestroy();
    }

    protected update(dt: number): void {
        this._model.tick(dt);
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
        if (this._model.status !== 'fail') return false;
        const returned = this._model.revive();
        return returned.length > 0 || (this._model.status as string) === 'playing';
    }

    public clearBasketToBoard(): boolean {
        if (this._model.status !== 'playing' || this._model.isSettled) return false;
        const returned = this._model.clearBasketToBoard();
        if (returned.length === 0) return false;
        void this._restoreReturnedItems(returned);
        return true;
    }

    public restartLevel(): Promise<void> {
        return this.enterLevel(this._model.levelId);
    }

    /** GM 直接通关：失败时返回 false；成功后结算并打开 WinPopup */
    public debugInstantWin(): boolean {
        if (!this._model.forceWin()) return false;
        const stars = this._model.settleWin();
        if (stars <= 0) return false;
        void AudioManager.instance.playEffect('sound/congratulations');
        AnalyticsMock.trackFinishLevel(
            this._model.levelId,
            true,
            stars,
            Math.floor(this._model.elapsedSeconds)
        );
        void LayerManager.instance.open(UIID.WinPopup, {
            level: this._model.levelId,
            stars,
            elapsed: Math.floor(this._model.elapsedSeconds),
            bg: this._model.levelConfig?.bg,
        });
        return true;
    }

    /**
     * 进入/切换关卡：加载配置 → 初始化模型 → 并行构建棋盘/订单槽/暂存篮 → 埋点与一次性引导提示。
     * 使用请求序号丢弃过期结果。
     */
    public async enterLevel(levelId: number): Promise<void> {
        const token = ++this._enterToken;
        this._fillBasketTipShown = false;
        LayerManager.instance.close(UIID.FillBasketTipPopup);

        let config: LevelConfig;
        try {
            config = await ConfigLoader.loadLevel(levelId);
        } catch (err) {
            if (token !== this._enterToken) return;
            const message = err instanceof Error ? err.message : String(err);
            console.error(`[GameLayer] ${message}`);
            void LayerManager.instance.toast(`第 ${levelId} 关加载失败`);
            return;
        }
        if (token !== this._enterToken) return;

        this._model.initLevel(config);
        if (this._levelTitleLabel) {
            this._levelTitleLabel.string = `第${config.levelId}关 ${config.levelName}`;
        }

        await Promise.all([
            this._boardView ? this._boardView.buildBoard(config) : Promise.resolve(),
            this.refreshAllOrders(),
            this.refreshBasket(),
        ]);
        if (token !== this._enterToken || !this.isValid) return;

        if (this._uiOpacity) {
            this._uiOpacity.opacity = 255;
        }

        AnalyticsMock.trackStartLevel(config.levelId);

        if (config.levelId === 1 && !UserData.instance.data.guideCompleted) {
            void LayerManager.instance.open(UIID.Guide);
        } else if (config.levelId === 2 && !UserData.instance.data.level2TipShown) {
            UserData.instance.data.level2TipShown = true;
            UserData.instance.save();
            void LayerManager.instance.open(UIID.Level2TipPopup);
        }
    }

    private bindUINodes(): void {
        for (const hideName of ['ndGuide1', 'ndGuide2', 'ndHint2', 'ndHint3', 'ndNoAdHint', 'ndDifficulty', 'ndTitleImg']) {
            const n = this.node.getChildByName(hideName);
            if (n) n.active = false;
        }
        for (const path of ['ndAdapterUI/ndPlayHint1', 'ndAdapterUI/ndPlayHint2', 'ndAdapterUI/btnFeedback']) {
            const n = this.node.getChildByPath(path);
            if (n) n.active = false;
        }

        const ndPart3 = this.node.getChildByName('ndPart3');
        if (ndPart3) {
            const imgBg = ndPart3.getChildByName('imgBg');
            this._boardView = ndPart3.getComponent(BoardView) || ndPart3.addComponent(BoardView);
            this._boardView.contentRoot = imgBg || ndPart3;
            this._boardView.bgSprite = imgBg?.getComponent(Sprite) || null;
            const host = imgBg || ndPart3;
            let itemsNode = host.getChildByName('items');
            if (!itemsNode) {
                itemsNode = new Node('items');
                host.addChild(itemsNode);
            }
            this._boardView.itemsContainer = itemsNode;
            this._boardView.setInteractionGuard(
                () => this._model.status !== 'playing' || this._model.isPaused || this._model.isSettled
            );
        }

        this._flyLayer = this.node.getChildByName('ndActionTop') || this.node.getChildByName('ndAction') || this.node;
        this._levelTitleLabel = this.node.getChildByPath('ndAdapterUI/levelName')?.getComponent(Label) || null;

        if (!this._uiBound) {
            this._uiBound = true;
            this.bindClick('ndAdapterUI/btnSet', this.onClickPause);
        }
    }

    private bindClick(path: string, handler: () => void): void {
        const n = this.node.getChildByPath(path);
        if (!n) return;
        const btn = n.getComponent(Button);
        if (btn) n.on(Button.EventType.CLICK, handler, this);
        else n.on(Node.EventType.TOUCH_END, handler, this);
    }

    private async setupSlots(): Promise<void> {
        const ndPart1 = this.node.getChildByPath('ndAdapterUI/ndPart1');
        if (ndPart1 && this._orderSlots.length === 0) {
            const prefab1 = await AssetsManager.instance.loadPrefab('assets_bundle', 'prefab/item/Part1Item');
            ndPart1.removeAllChildren();
            const xs = [-210, 0, 210];
            for (let i = 0; i < 3; i++) {
                const slotNode = instantiate(prefab1);
                slotNode.setPosition(xs[i], 0, 0);
                ndPart1.addChild(slotNode);
                const comp = slotNode.getComponent(Part1Item) || slotNode.addComponent(Part1Item);
                const btnFull = slotNode.getChildByPath('ndInfo/btnFull');
                if (btnFull) {
                    btnFull.on(Node.EventType.TOUCH_END, () => this.onClickOrderMagnet(i), this);
                }
                const ndAd = slotNode.getChildByName('ndAd');
                if (ndAd) {
                    ndAd.on(Node.EventType.TOUCH_END, () => this.onClickUnlockOrderSlot(i), this);
                }
                this._orderSlots.push(comp);
            }
        }

        const ndPart2 = this.node.getChildByPath('ndAdapterUI/ndPart2');
        if (ndPart2 && this._basketSlots.length === 0) {
            const prefab2 = await AssetsManager.instance.loadPrefab('assets_bundle', 'prefab/item/Part2Item');
            const bg = ndPart2.getChildByName('BG');
            for (const ch of [...ndPart2.children]) {
                if (ch !== bg) ch.destroy();
            }
            for (let i = 0; i < 7; i++) {
                const slotNode = instantiate(prefab2);
                slotNode.setPosition(-270 + i * 90, 0, 0);
                ndPart2.addChild(slotNode);
                const comp = slotNode.getComponent(Part2Item) || slotNode.addComponent(Part2Item);
                const ndAd = slotNode.getChildByName('ndAd');
                if (ndAd) {
                    ndAd.on(Node.EventType.TOUCH_END, () => this.onClickUnlockBasketSlot(), this);
                }
                this._basketSlots.push(comp);
            }
        }
    }

    private registerEvents(): void {
        this.unregisterEvents();
        EventManager.instance.on(GameEvent.ORDER_COMPLETED, this.onOrderCompleted, this);
        EventManager.instance.on(GameEvent.BASKET_FULL, this.onBasketFull, this);
        EventManager.instance.on(GameEvent.LEVEL_REVIVE, this.onRevive, this);
        EventManager.instance.on(GameEvent.LEVEL_RESTART, this.onRestart, this);
    }

    private unregisterEvents(): void {
        EventManager.instance.off(GameEvent.ORDER_COMPLETED, this.onOrderCompleted, this);
        EventManager.instance.off(GameEvent.BASKET_FULL, this.onBasketFull, this);
        EventManager.instance.off(GameEvent.LEVEL_REVIVE, this.onRevive, this);
        EventManager.instance.off(GameEvent.LEVEL_RESTART, this.onRestart, this);
    }

    private async refreshAllOrders(): Promise<void> {
        const orders = this._model.activeOrders;
        for (let i = 0; i < this._orderSlots.length; i++) {
            const slot = this._orderSlots[i];
            if (!slot) continue;
            if (i >= this._model.unlockedOrderSlots) {
                slot.setLockedAd(i);
            } else {
                await slot.setOrder(i, orders[i] || null);
            }
        }
    }

    private async refreshBasket(): Promise<void> {
        const items = this._model.basketItems;
        for (let i = 0; i < this._basketSlots.length; i++) {
            const locked = i >= this._model.unlockedBasketSlots;
            await this._basketSlots[i]?.setData(locked ? null : items[i] || null, locked);
        }
    }

    private async onClickUnlockOrderSlot(slotIndex: number): Promise<void> {
        if (slotIndex < 0 || slotIndex >= GameModel.MAX_ACTIVE_ORDERS) return;
        if (slotIndex < this._model.unlockedOrderSlots) return;
        void AudioManager.instance.playEffect('sound/clickButton');
        const ok = await PlatformManager.instance.showRewardedVideoAd('unlock_order_slot');
        AnalyticsMock.trackAdClick('unlock_order_slot', ok);
        if (!ok) {
            void LayerManager.instance.toast('广告未完整观看，无法解锁');
            return;
        }
        if (this._model.unlockOrderSlot()) {
            await this.refreshAllOrders();
            await this.refreshBasket();
            this.checkWinCondition();
        }
    }

    private async onClickUnlockBasketSlot(): Promise<void> {
        if (this._model.unlockedBasketSlots >= GameModel.MAX_BASKET_SLOTS) return;
        void AudioManager.instance.playEffect('sound/clickButton');
        const ok = await PlatformManager.instance.showRewardedVideoAd('unlock_basket_slot');
        AnalyticsMock.trackAdClick('unlock_basket_slot', ok);
        if (!ok) {
            void LayerManager.instance.toast('广告未完整观看，无法解锁');
            return;
        }
        if (this._model.unlockBasketSlot()) {
            await this.refreshBasket();
        }
    }

    private async onClickOrderMagnet(slotIndex: number): Promise<void> {
        const order = this._model.activeOrders[slotIndex];
        if (!order || order.completed) return;
        void AudioManager.instance.playEffect('sound/clickButton');
        const ok = await PlatformManager.instance.showRewardedVideoAd('order_fill_full');
        AnalyticsMock.trackAdClick('order_fill_full', ok);
        if (!ok) {
            void LayerManager.instance.toast('广告未完整观看');
            return;
        }

        const res = this._model.fillOrderFull(slotIndex);
        if (!res) return;
        let removed = 0;
        const active = this._boardView?.getActiveItems() || [];
        for (const item of active) {
            if (removed >= res.needFromScene) break;
            if (item.itemData && item.itemData.type === res.type) {
                this._boardView?.removeItem(item);
                if (item.node.isValid) item.node.destroy();
                removed++;
            }
        }
        this._orderSlots[slotIndex]?.refreshCount();
        await this.refreshBasket();
    }

    private onSceneItemClicked(sceneItem: Part3Item): void {
        if (!sceneItem.itemData) return;
        AudioManager.instance.vibrateShort();

        const worldStart = sceneItem.node.getWorldPosition();
        const res = this._model.handleSceneItemClick(sceneItem.itemData);
        if (res.target === 'invalid') {
            void AudioManager.instance.playEffect('sound/clickError');
            return;
        }
        if (res.target === 'blocked') {
            void AudioManager.instance.playEffect('sound/clickError');
            return;
        }

        this._boardView?.removeItem(sceneItem);
        const flyNode = sceneItem.node;
        const flyParent = this._flyLayer || this.node;
        flyNode.setParent(flyParent);

        if (res.target === 'order') {
            const effId = ConfigLoader.getItemEffect(sceneItem.itemData.assetId);
            void AudioManager.instance.playEffect(effId ? `sound/${effId}` : 'sound/clickRight1');
            const targetSlot = this._orderSlots[res.slotIndex];
            const worldEnd = targetSlot ? targetSlot.node.getWorldPosition() : new Vec3(0, 500, 0);
            ProjectileUtil.flyBezier(flyNode, worldStart, worldEnd, 0.32, 120, 0.4, () => {
                if (flyNode.isValid) flyNode.destroy();
                if (!this.isValid) return;
                targetSlot?.refreshCount();
                targetSlot?.playCollectPulse();
                this.checkWinCondition();
            });
        } else {
            void AudioManager.instance.playEffect('sound/itemFallBox');
            const targetSlot = this._basketSlots[res.slotIndex];
            const worldEnd = targetSlot ? targetSlot.node.getWorldPosition() : new Vec3(0, 399, 0);
            ProjectileUtil.flyBezier(flyNode, worldStart, worldEnd, 0.3, 90, 0.35, async () => {
                if (flyNode.isValid) flyNode.destroy();
                if (!this.isValid) return;
                await this.refreshBasket();
                if (!this.isValid) return;
                targetSlot?.playPopIn();
                if (
                    !this._fillBasketTipShown &&
                    this._model.basketItems.length === this._model.unlockedBasketSlots - 1
                ) {
                    this._fillBasketTipShown = true;
                    void LayerManager.instance.open(UIID.FillBasketTipPopup);
                }
            });
        }
    }

    private onOrderCompleted(slotIndex: number): void {
        void AudioManager.instance.playEffect('sound/clickRight1_end');
        const slot = this._orderSlots[slotIndex];
        slot?.playCompleteAnim(async () => {
            if (!this.isValid) return;
            const nextOrder = this._model.fillOrderSlot(slotIndex);
            const flushed = nextOrder ? this._model.flushBasketForOrder(slotIndex) : [];
            // 连续完成时，若 flush 已触发下一轮完成并替换了槽内订单，避免旧订单回写覆盖
            if (this._model.activeOrders[slotIndex] === nextOrder) {
                await slot?.setOrder(slotIndex, nextOrder);
            }
            if (!this.isValid) return;
            if (flushed.length > 0) {
                await this.refreshBasket();
                slot?.refreshCount();
            }
            this.checkWinCondition();
        });
    }

    private checkWinCondition(): void {
        if (this._model.isAllOrdersCompleted() && !this._model.isSettled) {
            const stars = this._model.settleWin();
            void AudioManager.instance.playEffect('sound/congratulations');
            AnalyticsMock.trackFinishLevel(
                this._model.levelId,
                true,
                stars,
                Math.floor(this._model.elapsedSeconds)
            );
            LayerManager.instance.close(UIID.FillBasketTipPopup);
            void LayerManager.instance.open(UIID.WinPopup, {
                level: this._model.levelId,
                stars,
                elapsed: Math.floor(this._model.elapsedSeconds),
                bg: this._model.levelConfig?.bg,
            });
        }
    }

    private onBasketFull(): void {
        void AudioManager.instance.playEffect('sound/clickError');
        this._model.settleFail('basket_full');
        AnalyticsMock.trackFinishLevel(
            this._model.levelId,
            false,
            0,
            Math.floor(this._model.elapsedSeconds)
        );
        LayerManager.instance.close(UIID.FillBasketTipPopup);
        void LayerManager.instance.open(UIID.FailPopup, { level: this._model.levelId });
    }

    private async onRevive(returned?: BasketSlotItem[]): Promise<void> {
        if (!this.isValid) return;
        if (returned && returned.length > 0) {
            await this._boardView?.returnItemsToBoard(returned);
            if (!this.isValid) return;
        }
        await this.refreshBasket();
    }

    private async onRestart(): Promise<void> {
        await this.enterLevel(this._model.levelId);
    }

    private async _restoreReturnedItems(returned: BasketSlotItem[]): Promise<void> {
        if (!this.isValid) return;
        await this._boardView?.returnItemsToBoard(returned);
        if (!this.isValid) return;
        await this.refreshBasket();
    }

    public onClickPause(): void {
        void AudioManager.instance.playEffect('sound/clickButton');
        this._model.isPaused = true;
        void LayerManager.instance.open(UIID.SetPopup, { inGame: true });
    }
}
