/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    AudioClip,
    Button,
    EditBox,
    EventMouse,
    EventTouch,
    JsonAsset,
    Label,
    Node,
    PolygonCollider2D,
    Prefab,
    ProgressBar,
    Slider,
    Sprite,
    SpriteFrame,
    UITransform,
    Vec2,
} from 'cc';
import { Part1Item } from '../assets/scripts/game/Part1Item';
import { Part2Item } from '../assets/scripts/game/Part2Item';
import { Part3Item } from '../assets/scripts/game/Part3Item';

const here = path.dirname(fileURLToPath(import.meta.url));

// Test 目录位于项目根目录，避免被 Cocos Creator 当作 assets 脚本编译
export const PROJECT_ROOT = path.resolve(here, '..');
export const ASSETS_DIR = path.join(PROJECT_ROOT, 'assets');
export const CONFIG_JSON_DIR = path.join(ASSETS_DIR, 'config', 'json');

export type MockLoadCallback = (err: Error | null, asset: any) => void;

/** 读取 Test/mocks/cc.mjs 暴露的控制对象 */
export function getMock(): any {
    const mock = (globalThis as any).__CC_MOCK__;
    if (!mock) {
        throw new Error('cc 替身尚未加载，请通过 assets/Test/register.mjs 运行测试');
    }
    return mock;
}

export function resetMock(): void {
    getMock().reset();
}

/** 清空本地存储替身（sys.localStorage） */
export function clearStorage(): void {
    getMock().clearStorage();
}

export interface NodeBuildSpec {
    active?: boolean;
    size?: number | { width: number; height: number };
    label?: string | Record<string, any>;
    sprite?: boolean | Record<string, any>;
    button?: boolean | Record<string, any>;
    slider?: boolean | Record<string, any>;
    progressBar?: boolean | Record<string, any>;
    editBox?: boolean | Record<string, any>;
    components?: any[];
    children?: Record<string, NodeBuildSpec>;
}

/**
 * 按配置批量构造节点树，可给节点挂 Label/Sprite/Button/Slider 等组件。
 * 例：makeNodeTree('Root', { children: { btnStart: { button: true }, title: { label: 'hi' } } })
 */
export function makeNodeTree(name: string, spec: NodeBuildSpec = {}): Node {
    const root = new Node(name);
    if (spec.active !== undefined) root.active = spec.active;
    if (spec.size !== undefined) {
        const tf = root.addComponent(UITransform as any) as any;
        if (typeof spec.size === 'number') tf.setContentSize(spec.size, spec.size);
        else tf.setContentSize(spec.size.width, spec.size.height);
    }
    if (spec.label !== undefined) {
        const label = root.addComponent(Label as any) as any;
        if (typeof spec.label === 'string') label.string = spec.label;
        else Object.assign(label, spec.label);
    }
    if (spec.sprite !== undefined) {
        const sprite = root.addComponent(Sprite as any) as any;
        if (typeof spec.sprite !== 'boolean') Object.assign(sprite, spec.sprite);
    }
    if (spec.button !== undefined) {
        const button = root.addComponent(Button as any) as any;
        if (typeof spec.button !== 'boolean') Object.assign(button, spec.button);
    }
    if (spec.slider !== undefined) {
        const slider = root.addComponent(Slider as any) as any;
        if (typeof spec.slider !== 'boolean') Object.assign(slider, spec.slider);
    }
    if (spec.progressBar !== undefined) {
        const bar = root.addComponent(ProgressBar as any) as any;
        if (typeof spec.progressBar !== 'boolean') Object.assign(bar, spec.progressBar);
    }
    if (spec.editBox !== undefined) {
        const editBox = root.addComponent(EditBox as any) as any;
        if (typeof spec.editBox !== 'boolean') Object.assign(editBox, spec.editBox);
    }
    if (spec.components) {
        for (const ctor of spec.components) {
            root.addComponent(ctor as any);
        }
    }
    if (spec.children) {
        for (const [childName, childSpec] of Object.entries(spec.children)) {
            root.addChild(makeNodeTree(childName, childSpec || {}));
        }
    }
    return root;
}

/** 读取 assets/config/json 下的配置 JSON（relPath 如 'levelconfig.json' 或 'level/level_1.json'） */
export function readConfigJson(relPath: string): any {
    const withExt = relPath.endsWith('.json') ? relPath : `${relPath}.json`;
    return JSON.parse(readFileSync(path.join(CONFIG_JSON_DIR, withExt), 'utf8'));
}

/** 读取原项目单关 JSON：assets/config/json/level/level_<levelId>.json */
export function readLevelJson(levelId: number): any {
    return readConfigJson(`level/level_${levelId}.json`);
}

export function makeJsonAsset(json: any): any {
    return new (JsonAsset as any)(json);
}

export function makeSpriteFrame(sizeOrWidth: number | { width: number; height: number }, height?: number): any {
    if (typeof sizeOrWidth === 'number') {
        return new (SpriteFrame as any)({ width: sizeOrWidth, height: height ?? sizeOrWidth });
    }
    return new (SpriteFrame as any)(sizeOrWidth);
}

export function makeItemPrefab(name = 'Item', options: any = {}): any {
    return new (Prefab as any)(name, options);
}

/** 给节点挂载指定组件并返回组件实例（测试辅助） */
export function attachComponent<T = any>(node: Node, ctor: new (...args: any[]) => T): T {
    return node.addComponent(ctor as any) as T;
}

/** 构造带可选多边形顶点的 Part3Item 物品预制体（测试遮挡/多边形命中用） */
export function makePart3ItemPrefab(
    size: { width: number; height: number } = { width: 200, height: 150 },
    polygon?: Array<{ x: number; y: number }>
): any {
    return makeCustomPrefab('Part3ItemMock', () => {
        const root = new Node('Part3Item');
        (root.addComponent(UITransform as any) as any).setContentSize(size.width, size.height);
        root.addComponent(Part3Item as any);
        const img = new Node('img');
        (img.addComponent(UITransform as any) as any).setContentSize(size.width, size.height);
        img.addComponent(Sprite as any);
        const collider = img.addComponent(PolygonCollider2D as any) as any;
        if (polygon) {
            collider.points = polygon.map((p) => new (Vec2 as any)(p.x, p.y));
        }
        root.addChild(img);
        return root;
    });
}

/** 构造单个触摸点（供 makeTouchEvent 使用） */
export function makeMockTouch(x: number, y: number, deltaX = 0, deltaY = 0): any {
    return {
        getUILocation: () => new (Vec2 as any)(x, y),
        getUIDelta: () => new (Vec2 as any)(deltaX, deltaY),
    };
}

/** 构造 EventTouch：可传触摸数组、{location,delta} 或位置坐标 */
export function makeTouchEvent(touchesOrLocation: any, delta?: { x: number; y: number }): any {
    if (Array.isArray(touchesOrLocation)) {
        return new (EventTouch as any)({ touches: touchesOrLocation });
    }
    if (
        touchesOrLocation &&
        typeof touchesOrLocation === 'object' &&
        ('touches' in touchesOrLocation || 'location' in touchesOrLocation)
    ) {
        return new (EventTouch as any)(touchesOrLocation);
    }
    const loc = touchesOrLocation || { x: 0, y: 0 };
    const touch = makeMockTouch(loc.x, loc.y, delta?.x || 0, delta?.y || 0);
    return new (EventTouch as any)({ touches: [touch], location: loc, delta: delta || { x: 0, y: 0 } });
}

/** 构造鼠标滚轮事件 */
export function makeMouseWheelEvent(scrollY: number): any {
    return new (EventMouse as any)(scrollY);
}

export function setBoardViewport(
    view: any,
    options: { contentW: number; contentH: number; viewW?: number; viewH?: number }
): void {
    const viewW = options.viewW ?? 720;
    const viewH = options.viewH ?? 1560;
    const boardTf = view.node.getComponent(UITransform as any) || view.node.addComponent(UITransform as any);
    boardTf.setContentSize(viewW, viewH);
    const root = view.contentRoot || view.node;
    const rootTf = root.getComponent(UITransform as any) || root.addComponent(UITransform as any);
    rootTf.setContentSize(options.contentW, options.contentH);
}

/** 模拟原版 prefab/item/Part1Item（供 GameLayer.setupSlots 默认加载） */
export function makePart1ItemPrefab(): any {
    return makeCustomPrefab('Part1Item', () => {
        const root = makeNodeTree('Part1Item', {
            components: [Part1Item],
            children: {
                ndInfo: {
                    children: {
                        btnFull: {},
                        imgIcon: { sprite: true },
                        labName: { label: '' },
                        img01: {},
                        labIndex: { label: '' },
                        ndTask: {
                            children: {
                                ndLab: {
                                    children: {
                                        lab_1: { label: '' },
                                        lab_2: { label: '' },
                                        lab_3: { label: '' },
                                    },
                                },
                            },
                        },
                    },
                },
                ndAd: {},
            },
        });
        return root;
    });
}

/** 模拟原版 prefab/item/Part2Item（供 GameLayer.setupSlots 默认加载） */
export function makePart2ItemPrefab(): any {
    return makeCustomPrefab('Part2Item', () => {
        return makeNodeTree('Part2Item', {
            components: [Part2Item],
            children: {
                ndInfo: { children: { img: { sprite: true } } },
                ndAd: {},
                ndHint: {},
            },
        });
    });
}

/** 构造一个挂有指定脚本组件的模拟页面预制体 */
export function makeLayerPrefabFromScript(name: string, ComponentClass: any, buildChildren?: (root: any) => void): any {
    return new (Prefab as any)(name, {
        build: () => {
            const root = new Node(name);
            if (buildChildren) buildChildren(root);
            root.addComponent(ComponentClass);
            return root;
        },
    });
}

/** 构造通用预制体（自定义节点构建函数） */
export function makeCustomPrefab(name: string, build: () => any): any {
    return new (Prefab as any)(name, { build });
}

/** 默认 notify 提示预制体（根节点下带一个 Label 子节点） */
export function makeNotifyPrefab(): any {
    return makeCustomPrefab('notify', () => {
        const root = new Node('notify');
        const labelNode = new Node('label');
        const label = labelNode.addComponent(Label as any);
        label.string = '';
        root.addChild(labelNode);
        return root;
    });
}

/** resources.load 请求记录（兼容旧测试替身） */
export function loadCalls(): Array<{ path: string; type: any }> {
    return getMock().state.calls;
}

/** Bundle 加载请求记录：{ bundle, path, type } */
export function bundleCalls(): Array<{ bundle: string; path: string; type: any }> {
    return getMock().state.bundleCalls;
}

/** assetManager.loadBundle 调用记录（按调用顺序） */
export function bundleLoadCalls(): string[] {
    return getMock().state.bundleLoadCalls;
}

export interface DefaultLoaderOptions {
    /** 覆盖 config:json/level/level_<id> 的返回 JSON（值为 null 时模拟空 JSON） */
    customLevels?: Record<string | number, any>;
    /** 指定 Bundle 缺失的物品预制体 assetId 列表 */
    omitPrefabs?: Record<string, string[]>;
    /** 指定 Bundle 缺失的物品贴图 assetId 列表 */
    omitTextures?: Record<string, string[]>;
    /** 模拟缺失的 config 关卡文件编号 */
    omitLevelFiles?: Array<number | string>;
    /** 模拟整个 config Bundle 资源加载失败 */
    configError?: string;
    /** 模拟背景加载失败的 Bundle 名称列表（assets_level / assets_bundle / resources） */
    failBackgrounds?: string[];
    /** 背景 SpriteFrame 原始尺寸（默认 1220x1560） */
    bgSizes?: Record<string, { width: number; height: number }>;
    /** 物品贴图回退创建 Sprite 节点时的原始尺寸 */
    spriteSizes?: Record<string, { width: number; height: number }>;
    /** 对真实资源目录中不存在的自定义 assetId 也返回模拟预制体 */
    prefabForMissing?: boolean;
    /** 自定义预制体工厂，用于模拟 Part3Item 等组件 */
    prefabFactory?: (assetId: string) => any;
    /** 请求延迟（毫秒），用于模拟异步竞态 */
    delay?: (bundle: string, path: string, type: any) => number;
    /** 相册图片 SpriteFrame 尺寸（默认 300x200） */
    albumSizes?: Record<string, { width: number; height: number }>;
    /** 按 `bundle:path` 精确覆写返回的资源（PreFab / SpriteFrame / JsonAsset / Error） */
    overrides?: Record<string, any>;
}

function hasOwn(obj: Record<string, any> | undefined, key: string | number): boolean {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * 安装默认 Bundle 加载替身：
 * - config：读取 assets/config/json 下的真实 JSON（可被 customLevels 覆盖）
 * - assets_level / assets_bundle / resources：提供背景 SpriteFrame
 * - assets_bundle / assets_items：优先按真实目录提供物品预制体，缺失时回退贴图 SpriteFrame
 */
export function installDefaultBundleLoader(options: DefaultLoaderOptions = {}): void {
    getMock().setBundleHandler((bundle: string, reqPath: string, type: any, cb: MockLoadCallback) => {
        const finish = (err: Error | null, asset: any) => {
            const delayMs = options.delay ? options.delay(bundle, reqPath, type) : 0;
            if (delayMs > 0) {
                setTimeout(() => cb(err, asset), delayMs);
            } else {
                queueMicrotask(() => cb(err, asset));
            }
        };

        // ---------------- 精确覆写 ----------------
        const overrideKey = `${bundle}:${reqPath}`;
        if (options.overrides && Object.prototype.hasOwnProperty.call(options.overrides, overrideKey)) {
            const override = options.overrides[overrideKey];
            if (override instanceof Error) {
                finish(override, null);
            } else {
                finish(null, override);
            }
            return;
        }

        // ---------------- config Bundle ----------------
        if (bundle === 'config') {
            if (options.configError) {
                finish(new Error(options.configError), null);
                return;
            }
            if (type === JsonAsset) {
                const levelMatch = /^json\/level\/level_(\d+)$/.exec(reqPath);
                if (levelMatch) {
                    const id = levelMatch[1];
                    if (options.omitLevelFiles && options.omitLevelFiles.map(String).includes(id)) {
                        finish(new Error(`找不到关卡文件 level_${id}`), null);
                        return;
                    }
                    if (hasOwn(options.customLevels, id)) {
                        const custom = options.customLevels![id];
                        finish(null, makeJsonAsset(custom === null ? null : JSON.parse(JSON.stringify(custom))));
                        return;
                    }
                }
                try {
                    const rel = reqPath.startsWith('json/') ? reqPath.slice('json/'.length) : reqPath;
                    const json = readConfigJson(rel);
                    finish(null, makeJsonAsset(json));
                } catch (err) {
                    finish(err as Error, null);
                }
                return;
            }
            finish(new Error(`mock 不支持的 config 资源类型：${reqPath}`), null);
            return;
        }

        // ---------------- 音频 AudioClip ----------------
        if (type === AudioClip) {
            if (reqPath.startsWith('sound/')) {
                finish(null, new (AudioClip as any)(reqPath));
                return;
            }
            finish(new Error(`mock 找不到音频 ${bundle}:${reqPath}`), null);
            return;
        }

        // ---------------- 背景 SpriteFrame ----------------
        if (type === SpriteFrame) {
            const bgLevelMatch = /^texture\/gamebg\/([^/]+)\/spriteFrame$/.exec(reqPath);
            if (bundle === 'assets_level' && bgLevelMatch) {
                if ((options.failBackgrounds || []).includes('assets_level')) {
                    finish(new Error(`模拟缺失背景 assets_level:${reqPath}`), null);
                    return;
                }
                const bg = bgLevelMatch[1];
                const size = (options.bgSizes && options.bgSizes[bg]) || { width: 1220, height: 1560 };
                finish(null, makeSpriteFrame(size));
                return;
            }

            const bgBundleMatch = /^texture\/bg\/bg_([^/]+)\/spriteFrame$/.exec(reqPath);
            if (bundle === 'assets_bundle' && bgBundleMatch) {
                if ((options.failBackgrounds || []).includes('assets_bundle')) {
                    finish(new Error(`模拟缺失背景 assets_bundle:${reqPath}`), null);
                    return;
                }
                const bg = bgBundleMatch[1];
                const size = (options.bgSizes && options.bgSizes[bg]) || { width: 1220, height: 1560 };
                finish(null, makeSpriteFrame(size));
                return;
            }

            if (bundle === 'resources' && reqPath.startsWith('texture/bg_start1')) {
                if ((options.failBackgrounds || []).includes('resources')) {
                    finish(new Error(`模拟缺失背景 resources:${reqPath}`), null);
                    return;
                }
                finish(null, makeSpriteFrame({ width: 720, height: 1560 }));
                return;
            }

            if (bundle === 'assets_bundle' && reqPath.startsWith('texture/main/')) {
                finish(null, makeSpriteFrame({ width: 180, height: 76 }));
                return;
            }

            const albumMatch = /^texture\/album\/([^/]+)\/spriteFrame$/.exec(reqPath);
            if (albumMatch && (bundle === 'assets_level' || bundle === 'assets_bundle')) {
                const size = (options.albumSizes && options.albumSizes[albumMatch[1]]) || { width: 300, height: 200 };
                finish(null, makeSpriteFrame(size));
                return;
            }

            const textureMatch = /^texture\/type\/(.+)\/spriteFrame$/.exec(reqPath);
            if ((bundle === 'assets_bundle' || bundle === 'assets_items') && textureMatch) {
                const assetId = textureMatch[1];
                if ((options.omitTextures?.[bundle] || []).includes(assetId)) {
                    finish(new Error(`模拟缺失贴图 ${bundle}:${reqPath}`), null);
                    return;
                }
                const realFile = path.join(ASSETS_DIR, bundle, 'texture', 'type', `${assetId}.png`);
                if (!options.prefabForMissing && !existsSync(realFile)) {
                    finish(new Error(`找不到贴图 ${bundle}:${reqPath}`), null);
                    return;
                }
                const size = (options.spriteSizes && options.spriteSizes[assetId]) || { width: 120, height: 90 };
                finish(null, makeSpriteFrame(size));
                return;
            }

            finish(new Error(`mock 找不到 SpriteFrame ${bundle}:${reqPath}`), null);
            return;
        }

        // ---------------- 资源包内通用 UI 预制体 ----------------
        if (type === Prefab && bundle === 'resources' && reqPath === 'common/prefab/notify') {
            finish(null, makeNotifyPrefab());
            return;
        }

        // ---------------- 订单槽 / 暂存篮槽位预制体 ----------------
        if (type === Prefab && bundle === 'assets_bundle' && reqPath === 'prefab/item/Part1Item') {
            finish(null, makePart1ItemPrefab());
            return;
        }
        if (type === Prefab && bundle === 'assets_bundle' && reqPath === 'prefab/item/Part2Item') {
            finish(null, makePart2ItemPrefab());
            return;
        }

        // ---------------- 物品 Prefab ----------------
        if (type === Prefab && (bundle === 'assets_bundle' || bundle === 'assets_items')) {
            const prefabMatch = /^prefab\/type\/(.+)$/.exec(reqPath);
            if (prefabMatch) {
                const assetId = prefabMatch[1];
                if ((options.omitPrefabs?.[bundle] || []).includes(assetId)) {
                    finish(new Error(`模拟缺失预制体 ${bundle}:${reqPath}`), null);
                    return;
                }
                if (options.prefabFactory) {
                    finish(null, options.prefabFactory(assetId));
                    return;
                }
                const realFile = path.join(ASSETS_DIR, bundle, 'prefab', 'type', `${assetId}.prefab`);
                if (!options.prefabForMissing && !existsSync(realFile)) {
                    finish(new Error(`找不到预制体 ${bundle}:${reqPath}`), null);
                    return;
                }
                finish(null, makeItemPrefab(assetId));
                return;
            }
        }

        finish(new Error(`mock 找不到资源 ${bundle}:${reqPath}`), null);
    });
}

/** 轮询等待条件成立 */
export function waitFor(predicate: () => boolean, message = '等待条件超时'): Promise<void> {
    const maxSteps = 400;
    return new Promise((resolve, reject) => {
        let steps = 0;
        const tick = () => {
            if (predicate()) {
                resolve();
                return;
            }
            steps += 1;
            if (steps >= maxSteps) {
                reject(new Error(message));
                return;
            }
            setImmediate(tick);
        };
        tick();
    });
}
