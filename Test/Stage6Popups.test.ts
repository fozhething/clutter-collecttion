/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Node } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { ComingSoonPopup } from '../assets/scripts/popups/ComingSoonPopup';
import { FeedbackPopup } from '../assets/scripts/popups/FeedbackPopup';
import { FirstPromptPopup } from '../assets/scripts/popups/FirstPromptPopup';
import { Level2TipPopup } from '../assets/scripts/popups/Level2TipPopup';
import { SidebarPopup } from '../assets/scripts/popups/SidebarPopup';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

let audioCalls: string[] = [];
let originalPlayEffect: typeof AudioManager.instance.playEffect;

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
    delete (globalThis as any).wx;
    PlatformManager.instance.configure({ mockMode: true });
    audioCalls = [];
    originalPlayEffect = AudioManager.instance.playEffect.bind(AudioManager.instance);
    AudioManager.instance.playEffect = (async (path: string) => {
        audioCalls.push(path);
    }) as any;
});

afterEach(() => {
    AudioManager.instance.playEffect = originalPlayEffect;
    delete (globalThis as any).wx;
    PlatformManager.instance.configure({ mockMode: true });
});

function stubLayer(): {
    closed: UIID[];
    toasts: string[];
    restore: () => void;
} {
    const lm = LayerManager.instance;
    const closed: UIID[] = [];
    const toasts: string[] = [];
    const originalClose = lm.close.bind(lm);
    const originalToast = lm.toast.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    return {
        closed,
        toasts,
        restore: () => {
            lm.close = originalClose;
            lm.toast = originalToast;
        },
    };
}

test('Level2TipPopup：点击 BG/btn_sure 播放 clickButton 并关闭，点击其它节点不关闭', () => {
    const stub = stubLayer();
    try {
        const root = makeNodeTree('Level2TipPopup', {
            children: {
                BG: { children: { btn_sure: {} } },
                other: {},
            },
        });
        const comp = root.addComponent(Level2TipPopup) as Level2TipPopup;
        comp.uiId = UIID.Level2TipPopup;
        comp.onAdded();

        root.getChildByName('other')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.closed, []);
        assert.deepEqual(audioCalls, []);

        root.getChildByPath('BG/btn_sure')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(audioCalls, ['sound/clickButton']);
        assert.deepEqual(stub.closed, [UIID.Level2TipPopup]);
    } finally {
        stub.restore();
    }
});

test('FirstPromptPopup：imgBg/btnExit 与 imgBg/btnSure 都播放音效并关闭自身', () => {
    const stub = stubLayer();
    try {
        const root = makeNodeTree('FirstPromptPopup', {
            children: { imgBg: { children: { btnExit: {}, btnSure: {} } } },
        });
        const comp = root.addComponent(FirstPromptPopup) as FirstPromptPopup;
        comp.uiId = UIID.FirstPromptPopup;
        comp.onAdded();

        root.getChildByPath('imgBg/btnExit')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.closed, [UIID.FirstPromptPopup]);
        root.getChildByPath('imgBg/btnSure')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.closed, [UIID.FirstPromptPopup, UIID.FirstPromptPopup]);
        assert.deepEqual(audioCalls, ['sound/clickButton', 'sound/clickButton']);
    } finally {
        stub.restore();
    }
});

test('SidebarPopup：点击根节点调用 PlatformManager.navigateToSidebar（Mock 日志）并关闭自身', () => {
    const stub = stubLayer();
    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: any[]) => logs.push(args.join(' '));
    try {
        const root = makeNodeTree('SidebarPopup');
        const comp = root.addComponent(SidebarPopup) as SidebarPopup;
        comp.uiId = UIID.SidebarPopup;
        comp.onAdded();

        root.emit(Node.EventType.TOUCH_END);
        assert.ok(logs.some((line) => line.includes('[PlatformManager:Mock] 跳转侧边栏复访')));
        assert.deepEqual(stub.closed, [UIID.SidebarPopup]);
    } finally {
        console.log = originalLog;
        stub.restore();
    }
});

test('FeedbackPopup：点击根节点关闭；onClickSubmit 弹出感谢 toast 并关闭', () => {
    const stub = stubLayer();
    try {
        const root = makeNodeTree('FeedbackPopup');
        const comp = root.addComponent(FeedbackPopup) as FeedbackPopup;
        comp.uiId = UIID.FeedbackPopup;
        comp.onAdded();

        root.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.closed, [UIID.FeedbackPopup]);
        assert.deepEqual(stub.toasts, []);

        comp.onClickSubmit();
        assert.deepEqual(stub.closed, [UIID.FeedbackPopup, UIID.FeedbackPopup]);
        assert.equal(stub.toasts.length, 1);
        assert.ok(stub.toasts[0].includes('感谢您的反馈'));
    } finally {
        stub.restore();
    }
});

test('ComingSoonPopup：onClickClose 关闭自身', () => {
    const stub = stubLayer();
    try {
        const root = makeNodeTree('ComingSoonPopup');
        const comp = root.addComponent(ComingSoonPopup) as ComingSoonPopup;
        comp.uiId = UIID.ComingSoonPopup;
        comp.onClickClose();
        assert.deepEqual(stub.closed, [UIID.ComingSoonPopup]);
    } finally {
        stub.restore();
    }
});
