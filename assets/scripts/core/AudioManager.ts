import { AudioClip, AudioSource, Node } from 'cc';
import { AssetsManager } from './AssetsManager';
import { UserData } from './UserData';

/**
 * 音频与震动管理器（单机版：缺失本地音频时安全降级）
 */
export class AudioManager {
    private static _instance: AudioManager | null = null;
    private _musicSource: AudioSource | null = null;
    private _effectSource: AudioSource | null = null;
    private _clipCache: Map<string, AudioClip> = new Map();

    public static get instance(): AudioManager {
        if (!this._instance) {
            this._instance = new AudioManager();
        }
        return this._instance;
    }

    public init(hostNode: Node): void {
        if (!this._musicSource) {
            this._musicSource = hostNode.addComponent(AudioSource);
            this._musicSource.playOnAwake = false;
            this._musicSource.loop = true;
        }
        if (!this._effectSource) {
            this._effectSource = hostNode.addComponent(AudioSource);
            this._effectSource.playOnAwake = false;
            this._effectSource.loop = false;
        }
    }

    public async playMusic(path = 'sound/background'): Promise<void> {
        const s = UserData.instance.data.settings;
        const vol = s.musicVolume ?? (s.music ? 1 : 0);
        if (!s.music || vol <= 0.02 || !this._musicSource) return;
        const clip = await this.tryLoadClip(path);
        if (!clip) return;
        this._musicSource.clip = clip;
        this._musicSource.volume = 0.6 * vol;
        if (!this._musicSource.playing) {
            this._musicSource.play();
        }
    }

    public stopMusic(): void {
        if (this._musicSource) {
            this._musicSource.volume = 0;
            this._musicSource.stop();
        }
    }

    public syncMusicState(): void {
        const s = UserData.instance.data.settings;
        const vol = s.musicVolume ?? (s.music ? 1 : 0);
        if (s.music && vol > 0.02) {
            if (this._musicSource && this._musicSource.playing) {
                this._musicSource.volume = 0.6 * vol;
            } else {
                this.playMusic();
            }
        } else {
            this.stopMusic();
        }
    }

    public async playEffect(path: string, volume = 1.0): Promise<void> {
        const s = UserData.instance.data.settings;
        const vol = s.effectVolume ?? (s.effect ? 1 : 0);
        if (!s.effect || vol <= 0.02 || !this._effectSource) return;
        const clip = await this.tryLoadClip(path);
        if (!clip) return;
        this._effectSource.volume = vol;
        this._effectSource.playOneShot(clip, volume);
    }

    public vibrateShort(): void {
        if (!UserData.instance.data.settings.vibrate) return;
        const wx = (globalThis as any).wx;
        if (wx && typeof wx.vibrateShort === 'function') {
            wx.vibrateShort({ type: 'light' });
        }
    }

    private async tryLoadClip(path: string): Promise<AudioClip | null> {
        if (this._clipCache.has(path)) {
            return this._clipCache.get(path)!;
        }
        for (const bundleName of ['assets_level', 'assets_bundle', 'resources']) {
            try {
                const clip = await AssetsManager.instance.loadAsset(bundleName, path, AudioClip);
                this._clipCache.set(path, clip);
                return clip;
            } catch {
                // 单机离线包未附带音频文件时静默忽略
            }
        }
        return null;
    }
}
