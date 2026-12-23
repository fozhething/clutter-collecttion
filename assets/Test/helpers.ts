/// <reference types="node" />
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JsonAsset, Prefab } from 'cc';

const here = path.dirname(fileURLToPath(import.meta.url));

// Test 目录已迁到 assets/Test，项目根目录在两级之上
export const PROJECT_ROOT = path.resolve(here, '..', '..');
export const LEVELS_DIR = path.join(PROJECT_ROOT, 'assets', 'resources', 'levels');

export type MockLoadCallback = (err: Error | null, asset: any) => void;

/** 读取 Test/mocks/cc.mjs 暴露的控制对象 */
export function getMock(): any {
    const mock = (globalThis as any).__CC_MOCK__;
    if (!mock) {
        throw new Error('cc 替身尚未加载，请通过 Test/register.mjs 运行测试');
    }
    return mock;
}

export function resetMock(): void {
    getMock().reset();
}

/** 读取项目里真实的关卡 JSON，测试同时校验配置本身 */
export function readLevelJson(levelId: number): any {
    return JSON.parse(readFileSync(path.join(LEVELS_DIR, `level_${levelId}.json`), 'utf8'));
}

export function makeJsonAsset(json: any): any {
    return new (JsonAsset as any)(json);
}

export function makeItemPrefab(): any {
    return new (Prefab as any)('Item');
}

/** 每次 load 请求的记录（path + 期望的资源类型） */
export function loadCalls(): Array<{ path: string; type: any }> {
    return getMock().state.calls;
}

/**
 * 安装使用真实关卡 JSON 的 resources.load 替身：
 * - prefab/Item → 立即成功返回物品预制体
 * - levels/level_<id> → 读取 assets/resources/levels 下的真实 JSON，文件不存在则回调错误
 * 所有回调都走微任务，模拟真实异步加载。
 */
export function installDefaultLoader(): void {
    getMock().setLoadHandler((reqPath: string, type: any, cb: MockLoadCallback) => {
        if (type === Prefab && reqPath === 'prefab/Item') {
            queueMicrotask(() => cb(null, makeItemPrefab()));
            return;
        }
        if (type === JsonAsset) {
            const matched = /^levels\/level_(\d+)$/.exec(reqPath);
            if (matched) {
                const levelId = Number(matched[1]);
                try {
                    const json = readLevelJson(levelId);
                    queueMicrotask(() => cb(null, makeJsonAsset(json)));
                } catch (err) {
                    queueMicrotask(() => cb(new Error(`找不到 level_${levelId}.json`), null));
                }
                return;
            }
        }
        queueMicrotask(() => cb(new Error(`mock 找不到资源 ${reqPath}`), null));
    });
}

/** 轮询等待条件成立（用 setImmediate 推进微任务队列，避免依赖真实时间） */
export function waitFor(predicate: () => boolean, message = '等待条件超时'): Promise<void> {
    const maxSteps = 200;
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
