/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AudioClip, AudioSource, Node } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { UserData } from '../assets/scripts/core/UserData';
import { bundleCalls, installDefaultBundleLoader, resetMock, waitFor } from './helpers';

function resetAudio(): any {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
    return am;
}

function audioCalls(): Array<{ bundle: string; path: string; type: any }> {
    return bundleCalls().filter((call) => call.type === AudioClip);
}

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    resetAudio();
    installDefaultBundleLoader();
});

afterEach(() => {
    delete (globalThis as any).wx;
});

test('init 挂载两个 AudioSource（music 循环、effect 单次），重复 init 不重复添加', () => {
    const am = resetAudio();
    const host = new Node('Canvas');

    am.init(host);
    am.init(host);

    const sources = host.getComponents(AudioSource) as AudioSource[];
    assert.equal(sources.length, 2);
    const music = am._musicSource as AudioSource;
    const effect = am._effectSource as AudioSource;
    assert.ok(music && effect);
    assert.notEqual(music, effect);
    assert.equal(music.playOnAwake, false);
    assert.equal(music.loop, true);
    assert.equal(effect.playOnAwake, false);
    assert.equal(effect.loop, false);
});

test('playMusic：关闭音乐或音量为 0 时不加载不播放；开启时从 assets_level 加载并循环播放', async () => {
    const am = resetAudio();
    const host = new Node('Canvas');
    am.init(host);
    const music = am._musicSource as AudioSource;

    UserData.instance.updateSetting('musicVolume', 0);
    await am.playMusic('sound/background');
    assert.equal(audioCalls().length, 0);
    assert.equal(music.playing, false);

    UserData.instance.updateSetting('musicVolume', 1);
    await am.playMusic('sound/background');
    assert.equal(audioCalls().length, 1);
    assert.equal(audioCalls()[0].bundle, 'assets_level');
    assert.equal(audioCalls()[0].path, 'sound/background');
    assert.ok(music.clip);
    assert.equal(music.volume, 0.6);
    assert.equal(music.playing, true);

    // 缓存命中，不重复请求
    await am.playMusic('sound/background');
    assert.equal(audioCalls().length, 1);
    assert.equal(music.playing, true);

    UserData.instance.updateSetting('musicVolume', 0.5);
    await am.playMusic('sound/background');
    assert.equal(music.volume, 0.3);
    assert.equal(audioCalls().length, 1);
});

test('playEffect：音效关闭时不加载；开启时 playOneShot 并按 effectVolume 设置音量', async () => {
    const am = resetAudio();
    const host = new Node('Canvas');
    am.init(host);
    const effect = am._effectSource as any;

    await am.playEffect('sound/clickButton');
    assert.equal(audioCalls().length, 1);
    assert.equal(effect.oneShotCalls.length, 1);
    assert.equal(effect.volume, 1);
    assert.equal(effect.oneShotCalls[0].volume, 1);
    assert.equal(effect.oneShotCalls[0].clip.name, 'sound/clickButton');

    UserData.instance.updateSetting('effectVolume', 0.6);
    await am.playEffect('sound/clickRight1', 0.5);
    assert.equal(effect.volume, 0.6);
    assert.equal(effect.oneShotCalls.length, 2);
    assert.equal(effect.oneShotCalls[1].volume, 0.5);
    assert.equal(effect.oneShotCalls[1].clip.name, 'sound/clickRight1');

    // 音效缓存：不重复加载
    assert.equal(audioCalls().length, 2);

    UserData.instance.updateSetting('effectVolume', 0);
    await am.playEffect('sound/clickError');
    assert.equal(effect.oneShotCalls.length, 2);
    assert.equal(audioCalls().length, 2);
});

test('音频加载按 assets_level → assets_bundle → resources 顺序回退，全部失败静默降级', async () => {
    const am = resetAudio();
    const host = new Node('Canvas');
    am.init(host);

    installDefaultBundleLoader({
        overrides: {
            'assets_level:sound/background': new Error('missing level audio'),
        },
    });
    await am.playMusic('sound/background');
    assert.deepEqual(
        audioCalls().map((call) => call.bundle),
        ['assets_level', 'assets_bundle']
    );
    assert.equal((am._musicSource as AudioSource).playing, true);

    resetMock();
    resetAudio();
    const host2 = new Node('Canvas2');
    am.init(host2);
    installDefaultBundleLoader({
        overrides: {
            'assets_level:sound/missing': new Error('no level'),
            'assets_bundle:sound/missing': new Error('no bundle'),
            'resources:sound/missing': new Error('no res'),
        },
    });
    await am.playEffect('sound/missing');
    assert.deepEqual(
        audioCalls().map((call) => call.bundle),
        ['assets_level', 'assets_bundle', 'resources']
    );
    assert.equal((am._effectSource as any).oneShotCalls.length, 0);
});

test('vibrateShort 在开启且有 wx 时调用 wx.vibrateShort，关闭时不调用', () => {
    const am = resetAudio();
    const calls: any[] = [];
    (globalThis as any).wx = {
        vibrateShort: (options: any) => calls.push(options),
    };

    am.vibrateShort();
    assert.deepEqual(calls, [{ type: 'light' }]);

    UserData.instance.updateSetting('vibrate', false);
    am.vibrateShort();
    assert.equal(calls.length, 1);
});

test('syncMusicState：关闭时停止，重新开启时恢复播放与音量', async () => {
    const am = resetAudio();
    const host = new Node('Canvas');
    am.init(host);
    const music = am._musicSource as AudioSource;

    am.syncMusicState();
    await waitFor(() => music.playing && !!music.clip, 'syncMusicState 未触发播放');
    assert.equal(music.volume, 0.6);

    UserData.instance.updateSetting('musicVolume', 0);
    am.syncMusicState();
    assert.equal(music.playing, false);
    assert.equal(music.volume, 0);

    UserData.instance.updateSetting('musicVolume', 0.5);
    am.syncMusicState();
    await waitFor(() => music.playing && Math.abs(music.volume - 0.3) < 1e-9, '恢复音乐播放失败');

    am.stopMusic();
    assert.equal(music.playing, false);
    assert.equal(music.volume, 0);
});
