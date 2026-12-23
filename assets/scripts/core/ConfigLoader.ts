import { JsonAsset } from 'cc';
import { AssetsManager } from './AssetsManager';

/** 订单配置：type 为分类编号字符串，count 为目标数量 */
export interface OrderConfig {
    type: string;
    count: number;
}

/** 归一化后的场景物品配置 */
export interface ContentConfig {
    /** `${原始 id}#${在 content 中的下标}`，保证关内唯一 */
    instanceId: string;
    /** 原始 id 短横线前的分类编号字符串，如 "103" */
    type: string;
    /** 原始 id，如 "103-2" */
    assetId: string;
    x: number;
    y: number;
    scaleX?: number;
    scaleY?: number;
    angle?: number;
}

/** 归一化后的单关配置（模型与视图可直接消费） */
export interface LevelConfig {
    levelId: number;
    levelName: string;
    theme: number;
    bg: string;
    bgPosX: number;
    activeOrderSlots: number;
    basketCapacity: number;
    orders: OrderConfig[];
    content: ContentConfig[];
}

/** 原项目 levelconfig.json 条目 */
export interface LevelSummaryConfig {
    level: number;
    name: string;
    theme: number;
    bg: number;
    end: number | null;
}

/** 原项目 itemtype.json 条目 */
export interface ItemTypeConfig {
    type: number;
    name: string;
    icon: string;
}

/** 原项目 itemeffect.json 条目 */
export interface ItemEffectConfig {
    id: string;
    effect: number;
}

/** 原项目 albumphoto.json 条目 */
export interface AlbumPhotoConfig {
    level: number;
    photoId: string;
    theme: number;
    themeName: string;
    slot: number;
    image: string;
}

interface RawLevelOrder {
    type: number | string;
    count: number;
}

interface RawLevelContent {
    id: string;
    x: number;
    y: number;
    scaleX?: number;
    scaleY?: number;
    angle?: number;
}

interface RawLevelData {
    bgPosX?: number;
    bg?: string | number;
    levelName?: string;
    order?: RawLevelOrder[];
    content?: RawLevelContent[];
}

/**
 * 关卡配置加载器：只负责从 config Bundle 读取原项目配置并归一化为 LevelConfig，
 * 不持有任何本局运行状态（状态由 GameModel 持有）。
 */
export class ConfigLoader {
    public static readonly DEFAULT_ORDER_SLOTS = 2;
    public static readonly DEFAULT_BASKET_SLOTS = 5;

    private static _loaded = false;
    private static _loadingPromise: Promise<void> | null = null;
    private static _levelConfigs: LevelSummaryConfig[] = [];
    private static _levelMap = new Map<number, LevelSummaryConfig>();
    private static _itemTypes = new Map<number, ItemTypeConfig>();
    public static itemEffects: ItemEffectConfig[] = [];
    public static albumPhotos: AlbumPhotoConfig[] = [];

    /** 加载 config/json 下的四份总表；重复调用不会重复加载 */
    public static async loadAll(): Promise<void> {
        if (this._loaded) return;
        if (this._loadingPromise) return this._loadingPromise;

        const promise = this._doLoadAll();
        this._loadingPromise = promise;
        try {
            await promise;
        } finally {
            if (this._loadingPromise === promise) {
                this._loadingPromise = null;
            }
        }
    }

    private static async _doLoadAll(): Promise<void> {
        const loader = AssetsManager.instance;
        const levels = await loader.loadAsset<JsonAsset>('config', 'json/levelconfig', JsonAsset);
        const items = await loader.loadAsset<JsonAsset>('config', 'json/itemtype', JsonAsset);
        const effects = await loader.loadAsset<JsonAsset>('config', 'json/itemeffect', JsonAsset);
        const photos = await loader.loadAsset<JsonAsset>('config', 'json/albumphoto', JsonAsset);

        this._levelConfigs = Array.isArray(levels.json) ? (levels.json as LevelSummaryConfig[]) : [];
        this._levelMap.clear();
        for (const summary of this._levelConfigs) {
            this._levelMap.set(summary.level, summary);
        }

        this._itemTypes.clear();
        const itemList = Array.isArray(items.json) ? (items.json as ItemTypeConfig[]) : [];
        for (const item of itemList) {
            this._itemTypes.set(item.type, item);
        }

        this.itemEffects = Array.isArray(effects.json) ? (effects.json as ItemEffectConfig[]) : [];
        this.albumPhotos = Array.isArray(photos.json) ? (photos.json as AlbumPhotoConfig[]) : [];
        this._loaded = true;
    }

    /** 读取单关 JSON 并转换为模型/视图可直接消费的 LevelConfig */
    public static async loadLevel(levelId: number): Promise<LevelConfig> {
        await this.loadAll();

        const path = `json/level/level_${levelId}`;
        const summary = this._levelMap.get(levelId);
        if (!summary) {
            throw new Error(`[ConfigLoader] 找不到关卡配置 levelId=${levelId}，路径 config:${path}`);
        }

        let asset: JsonAsset;
        try {
            asset = await AssetsManager.instance.loadAsset<JsonAsset>('config', path, JsonAsset);
        } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            throw new Error(`[ConfigLoader] 找不到关卡配置 levelId=${levelId}，路径 config:${path}（${detail}）`);
        }

        const raw = asset.json as RawLevelData | null;
        if (!raw || typeof raw !== 'object' || !Array.isArray(raw.order) || !Array.isArray(raw.content)) {
            throw new Error(`[ConfigLoader] 关卡配置格式无效 levelId=${levelId}，路径 config:${path}`);
        }

        return {
            levelId,
            levelName: raw.levelName || summary.name || '',
            theme: summary.theme ?? 0,
            bg: String(raw.bg ?? summary.bg ?? 1),
            bgPosX: raw.bgPosX || 0,
            activeOrderSlots: ConfigLoader.DEFAULT_ORDER_SLOTS,
            basketCapacity: ConfigLoader.DEFAULT_BASKET_SLOTS,
            orders: raw.order.map((item) => ({
                type: String(item.type),
                count: item.count,
            })),
            content: raw.content.map((item, index) => ({
                instanceId: `${item.id}#${index}`,
                type: String(item.id).split('-')[0],
                assetId: item.id,
                x: item.x,
                y: item.y,
                scaleX: item.scaleX ?? 1,
                scaleY: item.scaleY ?? 1,
                angle: item.angle ?? 0,
            })),
        };
    }

    /** 按分类编号取中文名；找不到时返回 `物品#${type}` */
    public static getItemTypeName(type: string | number): string {
        const numericType = typeof type === 'number' ? type : Number(type);
        const found = this._itemTypes.get(numericType);
        return found ? found.name : `物品#${type}`;
    }

    /** 按分类编号取 itemtype 配置（含 name / icon）；找不到返回 undefined */
    public static getItemType(type: string | number): ItemTypeConfig | undefined {
        const numericType = typeof type === 'number' ? type : Number(type);
        const found = this._itemTypes.get(numericType);
        return found ? { ...found } : undefined;
    }

    /** 按物品素材 id（如 "103-2"）取 itemeffect.json 中的效果编号；找不到返回 undefined */
    public static getItemEffect(id: string): number | undefined {
        const found = this.itemEffects.find((item) => item.id === id);
        return found ? found.effect : undefined;
    }

    /** 按关卡编号取 levelconfig 条目 */
    public static getLevelSummary(levelId: number): LevelSummaryConfig | undefined {
        const summary = this._levelMap.get(levelId);
        return summary ? { ...summary } : undefined;
    }

    /** 返回关卡总表副本（需先 loadAll；未加载时返回空数组） */
    public static getLevelConfigs(): LevelSummaryConfig[] {
        return this._levelConfigs.map((item) => ({ ...item }));
    }
}
