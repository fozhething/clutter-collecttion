import { Asset, AssetManager, assetManager, Prefab, SpriteFrame } from 'cc';

/**
 * 资源与 Bundle 管理器：统一从 Asset Bundle 加载配置与美术资源。
 * 只负责加载与缓存 Bundle，不承载任何玩法状态。
 */
export class AssetsManager {
    private static _instance: AssetsManager | null = null;

    private _bundles = new Map<string, AssetManager.Bundle>();
    private _pendingBundles = new Map<string, Promise<AssetManager.Bundle>>();

    public static get instance(): AssetsManager {
        if (!this._instance) {
            this._instance = new AssetsManager();
        }
        return this._instance;
    }

    /** 顺序预加载核心 Bundle（默认 ['resources', 'config', 'assets_bundle']），每完成一个回调 (i+1)/n */
    public async preloadCoreBundles(
        onProgress?: (ratio: number) => void,
        names: string[] = ['resources', 'config', 'assets_bundle']
    ): Promise<void> {
        for (let i = 0; i < names.length; i++) {
            await this.loadBundle(names[i]);
            onProgress?.((i + 1) / names.length);
        }
    }

    /** 加载（或复用已缓存的）Bundle */
    public loadBundle(name: string): Promise<AssetManager.Bundle> {
        const cached = this._bundles.get(name);
        if (cached) {
            return Promise.resolve(cached);
        }
        const pending = this._pendingBundles.get(name);
        if (pending) {
            return pending;
        }

        const promise = new Promise<AssetManager.Bundle>((resolve, reject) => {
            const existing = assetManager.getBundle(name);
            if (existing) {
                this._bundles.set(name, existing);
                resolve(existing);
                return;
            }
            assetManager.loadBundle(name, (err, bundle) => {
                if (err || !bundle) {
                    const detail = err ? (err as Error).message || String(err) : '空 Bundle';
                    reject(new Error(`[AssetsManager] 加载 Bundle 失败 ${name}：${detail}`));
                    return;
                }
                this._bundles.set(name, bundle);
                resolve(bundle);
            });
        });

        this._pendingBundles.set(name, promise);
        promise.then(
            () => this._pendingBundles.delete(name),
            () => this._pendingBundles.delete(name)
        );
        return promise;
    }

    /** 获取已缓存的 Bundle（不触发加载） */
    public getBundle(name: string): AssetManager.Bundle | null {
        return this._bundles.get(name) || assetManager.getBundle(name);
    }

    /** 从指定 Bundle 加载资源 */
    public async loadAsset<T extends Asset>(
        bundleName: string,
        path: string,
        type: new (...args: any[]) => T
    ): Promise<T> {
        let bundle: AssetManager.Bundle;
        try {
            bundle = await this.loadBundle(bundleName);
        } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            throw new Error(`[AssetsManager] 加载资源失败 ${bundleName}:${path}（${detail}）`);
        }

        return new Promise<T>((resolve, reject) => {
            bundle.load(path, type as any, (err, asset) => {
                if (err || !asset) {
                    const detail = err ? (err as Error).message || String(err) : '空资源';
                    reject(new Error(`[AssetsManager] 加载资源失败 ${bundleName}:${path}（${detail}）`));
                    return;
                }
                resolve(asset as T);
            });
        });
    }

    public loadPrefab(bundleName: string, path: string): Promise<Prefab> {
        return this.loadAsset(bundleName, path, Prefab);
    }

    public loadSpriteFrame(bundleName: string, path: string): Promise<SpriteFrame> {
        const sfPath = path.endsWith('/spriteFrame') ? path : `${path}/spriteFrame`;
        return this.loadAsset(bundleName, sfPath, SpriteFrame);
    }
}
