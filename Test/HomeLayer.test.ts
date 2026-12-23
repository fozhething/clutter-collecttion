/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { Label, Node } from 'cc';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { UserData } from '../assets/scripts/core/UserData';
import { HomeLayer } from '../assets/scripts/layers/HomeLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { resetMock, waitFor } from './helpers';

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

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
});

afterEach(() => {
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

test('onAdded 显示/隐藏规则与刷新显示：第 1 关、能量 5、已满、相册未读角标隐藏', () => {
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
    UserData.instance.completeLevel(1);
    assert.equal(labels.labLevel.string, '第 2 关');

    UserData.instance.data.unlockedPhotos.push('photo-001');
    EventManager.instance.emit(GameEvent.ALBUM_PHOTO_UNLOCKED);
    assert.equal(nodes.albumUnread.active, true);

    UserData.instance.data.energy = 3;
    EventManager.instance.emit(GameEvent.ENERGY_CHANGED);
    assert.equal(labels.labEnergy.string, '3');
});

test('点击 btnStart：以当前关打开 GameLayer 并关闭 HomeLayer', async () => {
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
        UserData.instance.data.currentLevel = 3;
        EventManager.instance.emit(GameEvent.LEVEL_PROGRESS_CHANGED);

        nodes.btnStart.emit(Node.EventType.TOUCH_END);
        await waitFor(() => opened.length === 1 && closed.length === 1, '未触发开始游戏流程');

        assert.deepEqual(opened, [{ id: UIID.GameLayer, params: { level: 3 } }]);
        assert.deepEqual(closed, [UIID.HomeLayer]);
    } finally {
        lm.open = originalOpen;
        lm.close = originalClose;
    }
});

test('点击 btnMoreLevel 打开 LevelLayer', async () => {
    const lm = LayerManager.instance;
    const opened: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    lm.open = (async (id: UIID) => {
        opened.push(id);
        return null;
    }) as any;
    try {
        const { comp, nodes } = createHomeNode();
        comp.onAdded();
        nodes.btnMoreLevel.emit(Node.EventType.TOUCH_END);
        await waitFor(() => opened.includes(UIID.LevelLayer), '未打开 LevelLayer');
        assert.deepEqual(opened, [UIID.LevelLayer]);
    } finally {
        lm.open = originalOpen;
    }
});

test('其余入口（相册/排行/设置/侧边栏/分享/能量）点击提示暂未开放', async () => {
    const lm = LayerManager.instance;
    const toasts: string[] = [];
    const originalToast = lm.toast.bind(lm);
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    try {
        const { comp, nodes } = createHomeNode();
        comp.onAdded();
        for (const node of [
            nodes.btnAlbum,
            nodes.btnRank,
            nodes.btnSet,
            nodes.btnSidebar,
            nodes.btnShare,
            nodes.ndEnergy,
        ]) {
            node.emit(Node.EventType.TOUCH_END);
        }
        await waitFor(() => toasts.length === 6, '未触发全部暂未开放提示');
        assert.deepEqual(toasts, ['暂未开放', '暂未开放', '暂未开放', '暂未开放', '暂未开放', '暂未开放']);
    } finally {
        lm.toast = originalToast;
    }
});
