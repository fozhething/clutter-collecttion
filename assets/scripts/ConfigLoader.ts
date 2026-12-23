import { JsonAsset, resources } from 'cc';

/** 订单配置：type 为收集分类，count 为目标数量 */
export interface OrderConfig {
    type: string;
    count: number;
}

/** 场景物品配置：x/y 为棋盘父节点局部坐标 */
export interface ContentConfig {
    instanceId: string;
    type: string;
    assetId: string;
    x: number;
    y: number;
    scaleX?: number;
    scaleY?: number;
    angle?: number;
}

/** 单关配置（assets/resources/levels/level_<levelId>.json） */
export interface LevelConfig {
    levelId: number;
    levelName: string;
    activeOrderSlots: number;
    basketCapacity: number;
    orders: OrderConfig[];
    content: ContentConfig[];
}

/**
 * 关卡配置加载器：只负责按编号读取 JSON 并返回有类型的配置，
 * 不持有本局运行状态（状态由 GameModel 持有）。
 */
export class ConfigLoader {
    /**
     * 根据关卡编号异步读取 assets/resources/levels/level_<levelId>.json。
     * 缺失或格式错误时抛出带关卡编号的错误，便于定位。
     */
    public static loadLevel(levelId: number): Promise<LevelConfig> {
        const path = `levels/level_${levelId}`;
        return new Promise<LevelConfig>((resolve, reject) => {
            resources.load(path, JsonAsset, (err, asset) => {
                if (err || !asset) {
                    reject(new Error(`[ConfigLoader] 找不到关卡配置 levelId=${levelId}，路径 resources/${path}.json`));
                    return;
                }
                const raw = asset.json as LevelConfig | null;
                if (!raw || typeof raw !== 'object' || !Array.isArray(raw.orders) || !Array.isArray(raw.content)) {
                    reject(new Error(`[ConfigLoader] 关卡配置格式无效 levelId=${levelId}，路径 resources/${path}.json`));
                    return;
                }
                // 返回深拷贝，避免调用方修改到 resources 缓存的同一份 JSON 数据
                resolve(JSON.parse(JSON.stringify(raw)) as LevelConfig);
            });
        });
    }
}
