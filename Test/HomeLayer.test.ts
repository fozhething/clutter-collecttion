/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AudioClip, AudioSource, Label, Node } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { UserData } from '../assets/scripts/core/UserData';
import { HomeLayer } from '../assets/scripts/layers/HomeLayer';
import { PlatformManager } from '../assets/scripts/platform/PlatformManager';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { bundleCalls, installDefaultBundleLoader, resetMock, waitFor } from './helpers';

const OTHER_LOGOS = [
    'img_zjkx',
    'img_wlyn',
    'img_yzcyg',
    'img_kxbxt',
    'img_hjzzz',
    'img_wzsmf',
    'img_btzzz',
    'img_jnysh',
    'img_nxsgj',
];

const created: HomeLayer[] = [];

function resetAudio(): any {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
    return am;
}

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    resetAudio();
});

afterEach(() => {
    delete (globalThis as any).location;
    for (const comp of created) {
        EventManager.instance.targetOff(comp);
    }
    created.length = 0;
});

function addLabel(parent: Node, name: string, text = ''): Label {
    const node = new Node(name);
    const label = node.addComponent(Label) as Label;
    label.string = text;
    parent.addChild(node);
    return label;
}

function createHomeNode(): {
    root: Node;
    comp: HomeLayer;
    labels: Record<string, Label>;
    nodes: Record<string, Node>;
} {
    const root = new Node('HomeLayer');
    for (const name of ['img_fkszw', ...OTHER_LOGOS]) {
        root.addChild(new Node(name));
    }
    const labLevelNode = new Node('labLevel');
    const labLevel = labLevelNode.addComponent(Label) as Label;
    root.addChild(labLevelNode);

    const ndEnergyAct = new Node('ndEnergyAct');
    root.addChild(ndEnergyAct);

    const btnAlbum = new Node('btnAlbum');
    const albumUnread = new Node('AlbumUnread');
    btnAlbum.addChild(albumUnread);
    root.addChild(btnAlbum);

    const btnMoreLevel = new Node('btnMoreLevel');
    const ndNewLevel = new Node('ndNewLevel');
    btnMoreLevel.addChild(ndNewLevel);
    root.addChild(btnMoreLevel);

    const btnStart = new Node('btnStart');
    root.addChild(btnStart);
    const btnRank = new Node('btnRank');
    root.addChild(btnRank);

    const ndTop = new Node('ndTop');
    root.addChild(ndTop);
    const playHint = new Node('ndPlayHint');
    ndTop.addChild(playHint);
    const btnFeedback = new Node('btnFeedback');
    ndTop.addChild(btnFeedback);
    const btnSet = new Node('btnSet');
    ndTop.addChild(btnSet);
    const btnSidebar = new Node('btnSidebar');
    ndTop.addChild(btnSidebar);
    const btnShare = new Node('btnShare');
    ndTop.addChild(btnShare);
    const ndEnergy = new Node('ndEnergy');
    ndTop.addChild(ndEnergy);
    const labEnergy = addLabel(ndEnergy, 'labEnergy');
    const labTime = addLabel(ndEnergy, 'labTime');

    const comp = root.addComponent(HomeLayer) as HomeLayer;
    created.push(comp);
    return {
        root,
        comp,
        labels: { labLevel, labEnergy, labTime },
        nodes: {
            img_fkszw: root.getChildByName('img_fkszw')!,
            img_zjkx: root.getChildByName('img_zjkx')!,
            ndEnergyAct,
            albumUnread,
            ndNewLevel,
            playHint,
            btnFeedback,
            btnStart,
            btnMoreLevel,
            btnAlbum,
            btnRank,
            btnSet,
            btnSidebar,
            btnShare,
            ndEnergy,
        },
    };
}

test('onAdded 显示/隐藏规则与刷新显示：第 1 关、体力 5、已满、相册未读角标隐藏', () => {
    const { root, comp, labels, nodes } = createHomeNode();
    comp.uiId = UIID.HomeLayer;

    comp.onAdded();

    assert.equal(nodes.img_fkszw.active, true);
    assert.equal(nodes.img_zjkx.active, false);
    for (const name of OTHER_LOGOS.slice(1)) {
        assert.equal(root.getChildByName(name)!.active, false, `${name} 应隐藏`);
    }
    assert.equal(nodes.ndEnergyAct.active, false);
    assert.equal(nodes.playHint.active, false);
    assert.equal(nodes.btnFeedback.active, false);
    assert.equal(nodes.ndNewLevel.active, true);
    assert.equal(labels.labLevel.string, '第 1 关');
    assert.equal(labels.labEnergy.string, '5');
    assert.equal(labels.labTime.string, '已满');
    assert.equal(nodes.albumUnread.active, false);

    // 进度变化事件触发刷新
    UserData.instance.recordLevelWin(1, 3, 0);
    assert.equal(labels.labLevel.string, '第 2 关');

    UserData.instance.unlockPhoto('photo-001');
    assert.equal(nodes.albumUnread.active, true);

    UserData.instance.data.energy = 3;
    EventManager.instance.emit(GameEvent.ENERGY_CHANGED);
    assert.equal(labels.labEnergy.string, '3');
});

test('refreshUI 体力未满时 labTime 按 5 分钟恢复周期显示 mm:ss 倒计时', () => {
    const originalNow = Date.now;
    const nowMs = 1_700_000_000_000;
    Date.now = () => nowMs;
    try {
        const { comp, labels } = createHomeNode();
        UserData.instance.data.energy = 3;
        UserData.instance.data.lastEnergyRecoverTime = nowMs / 1000 - 100;
        comp.onAdded();
        assert.equal(labels.labEnergy.string, '3');
        assert.equal(labels.labTime.string, '03:20');

        UserData.instance.data.lastEnergyRecoverTime = nowMs / 1000 - 250;
        EventManager.instance.emit(GameEvent.ENERGY_CHANGED);
        assert.equal(labels.labTime.string, '00:50');
    } finally {
        Date.now = originalNow;
    }
});

test('点击 btnStart：消耗 1 点体力并派发 ENERGY_CHANGED，以当前关打开 GameLayer 并关闭 HomeLayer', async () => {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    let energyEvents = 0;
    const onEnergy = () => {
        energyEvents++;
    };
    EventManager.instance.on(GameEvent.ENERGY_CHANGED, onEnergy);
    try {
        const { comp, nodes } = createHomeNode();
        comp.uiId = UIID.HomeLayer;
        comp.onAdded();
        UserData.instance.data.currentLevel = 3;

        nodes.btnStart.emit(Node.EventType.TOUCH_END);
        await waitFor(() => opened.length === 1 && closed.length === 1, '未触发开始游戏流程');

        assert.equal(UserData.instance.data.energy, 4);
        assert.equal(energyEvents, 1);
        assert.deepEqual(opened, [{ id: UIID.GameLayer, params: { level: 3 } }]);
        assert.deepEqual(closed, [UIID.HomeLayer]);
    } finally {
        EventManager.instance.off(GameEvent.ENERGY_CHANGED, onEnergy);
        lm.open = originalOpen;
        lm.close = originalClose;
    }
});

test('体力为 0 时点击 btnStart：打开 AddEnergyPopup，不进入玩法也不关闭首页', async () => {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        const { comp, nodes } = createHomeNode();
        comp.uiId = UIID.HomeLayer;
        comp.onAdded();
        UserData.instance.data.energy = 0;

        nodes.btnStart.emit(Node.EventType.TOUCH_END);
        await waitFor(() => opened.length === 1, '体力不足未打开加体力弹窗');

        assert.deepEqual(opened, [{ id: UIID.AddEnergyPopup, params: undefined }]);
        assert.deepEqual(closed, []);
        assert.equal(UserData.instance.data.energy, 0);
    } finally {
        lm.open = originalOpen;
        lm.close = originalClose;
    }
});

test('点击 btnMoreLevel 打开 LevelLayer，相册/排行/设置/侧边栏/加体力打开对应弹窗，分享调用平台', async () => {
    installDefaultBundleLoader();
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const toasts: string[] = [];
    const shareCalls: string[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalToast = lm.toast.bind(lm);
    const originalShare = PlatformManager.instance.shareAppMessage.bind(PlatformManager.instance);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    PlatformManager.instance.shareAppMessage = (async (query = '') => {
        shareCalls.push(query);
        return true;
    }) as any;
    try {
        const { root, comp, nodes } = createHomeNode();
        comp.uiId = UIID.HomeLayer;
        AudioManager.instance.init(root);
        comp.onAdded();

        nodes.btnAlbum.emit(Node.EventType.TOUCH_END);
        nodes.btnRank.emit(Node.EventType.TOUCH_END);
        nodes.btnSet.emit(Node.EventType.TOUCH_END);
        nodes.btnSidebar.emit(Node.EventType.TOUCH_END);
        nodes.btnShare.emit(Node.EventType.TOUCH_END);
        nodes.ndEnergy.emit(Node.EventType.TOUCH_END);
        nodes.btnMoreLevel.emit(Node.EventType.TOUCH_END);

        await waitFor(
            () =>
                opened.length === 6 &&
                shareCalls.length === 1 &&
                (AudioManager.instance as any)._effectSource.oneShotCalls.length >= 7,
            '首页入口点击未全部生效'
        );

        assert.deepEqual(opened, [
            { id: UIID.AlbumLayer, params: undefined },
            { id: UIID.RankPopup, params: undefined },
            { id: UIID.SetPopup, params: { inGame: false } },
            { id: UIID.SidebarPopup, params: undefined },
            { id: UIID.AddEnergyPopup, params: undefined },
            { id: UIID.LevelLayer, params: undefined },
        ]);
        assert.deepEqual(toasts, []);
        assert.deepEqual(shareCalls, ['']);
        const effectSource = (AudioManager.instance as any)._effectSource as any;
        assert.equal(effectSource.oneShotCalls.length, 7);
        assert.ok(
            bundleCalls().some(
                (call) => call.bundle === 'assets_level' && call.path === 'sound/clickButton' && call.type === AudioClip
            )
        );
    } finally {
        lm.open = originalOpen;
        lm.toast = originalToast;
        PlatformManager.instance.shareAppMessage = originalShare;
    }
});

test('GM 自动入口：location.search 含 gm=1 时首页短延迟后打开 GMLayer，重复 onAdded 不重复打开', async () => {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const originalOpen = lm.open.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    try {
        (globalThis as any).location = { search: '?foo=1&gm=1' };
        const { comp } = createHomeNode();
        comp.onAdded();
        await new Promise((resolve) => setTimeout(resolve, 90));
        assert.ok(opened.some((call) => call.id === UIID.GMLayer));
        assert.equal(opened.filter((call) => call.id === UIID.GMLayer).length, 1);

        comp.onAdded();
        await new Promise((resolve) => setTimeout(resolve, 90));
        assert.equal(opened.filter((call) => call.id === UIID.GMLayer).length, 1);
    } finally {
        lm.open = originalOpen;
    }
});

test('GM 自动入口：无 gm=1 参数或 location 不存在时不自动打开 GM 面板', async () => {
    const lm = LayerManager.instance;
    const opened: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    lm.open = (async (id: UIID) => {
        opened.push(id);
        return null;
    }) as any;
    try {
        const first = createHomeNode();
        first.comp.onAdded();
        await new Promise((resolve) => setTimeout(resolve, 90));
        assert.equal(opened.includes(UIID.GMLayer), false);

        (globalThis as any).location = { search: '?foo=1' };
        const second = createHomeNode();
        second.comp.onAdded();
        await new Promise((resolve) => setTimeout(resolve, 90));
        assert.equal(opened.includes(UIID.GMLayer), false);
    } finally {
        lm.open = originalOpen;
    }
});

test('onAdded 显示 Banner 并注册每秒刷新，onRemoved 隐藏 Banner 并取消定时刷新', () => {
    const showCalls: number[] = [];
    const hideCalls: number[] = [];
    const originalShow = PlatformManager.instance.showBannerAd.bind(PlatformManager.instance);
    const originalHide = PlatformManager.instance.hideBannerAd.bind(PlatformManager.instance);
    PlatformManager.instance.showBannerAd = () => {
        showCalls.push(1);
    };
    PlatformManager.instance.hideBannerAd = () => {
        hideCalls.push(1);
    };
    try {
        const { comp } = createHomeNode();
        comp.onAdded();
        assert.equal(showCalls.length, 1);
        assert.equal(hideCalls.length, 0);
        assert.equal((comp as any).isScheduled((comp as any).refreshUI), true);

        comp.onRemoved();
        assert.equal(hideCalls.length, 1);
        assert.equal((comp as any).isScheduled((comp as any).refreshUI), false);
    } finally {
        PlatformManager.instance.showBannerAd = originalShow;
        PlatformManager.instance.hideBannerAd = originalHide;
    }
});
