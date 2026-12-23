/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AudioSource, Button, Label, Layout, Mask, Node, UIOpacity, UITransform } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import { EventManager, GameEvent } from '../assets/scripts/core/EventManager';
import { UserData } from '../assets/scripts/core/UserData';
import { LevelLayer } from '../assets/scripts/layers/LevelLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { installDefaultBundleLoader, resetMock, waitFor } from './helpers';

function resetAudio(): void {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
}

beforeEach(async () => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    resetAudio();
    installDefaultBundleLoader();
    await ConfigLoader.loadAll();
});

afterEach(() => {
    // 每项测试自行恢复 LayerManager 的原方法
});

function createLevelNode(): { root: Node; comp: LevelLayer } {
    const root = new Node('LevelLayer');
    const template = new Node('ndItem');
    for (const name of ['imgBg', 'imgBg1', 'imgTitleBg', 'imgTitleBg1', 'imgNew', 'img_time']) {
        const n = new Node(name);
        template.addChild(n);
    }
    const ndStar = new Node('ndStar');
    template.addChild(ndStar);
    for (let s = 1; s <= 3; s++) {
        ndStar.addChild(new Node(`imgStar${s}2`));
    }
    for (const name of ['labLevel', 'labName', 'labTime']) {
        const n = new Node(name);
        const label = n.addComponent(Label) as Label;
        label.string = '';
        template.addChild(n);
    }
    root.addChild(template);

    const ndTop = new Node('ndTop');
    root.addChild(ndTop);
    ndTop.addChild(new Node('btnExit'));
    ndTop.addChild(new Node('btnDetail'));
    const listView = new Node('ndListView');
    listView.addComponent(UITransform).setContentSize(720, 940);
    listView.addComponent(Mask);
    ndTop.addChild(listView);

    const comp = root.addComponent(LevelLayer) as LevelLayer;
    comp.uiId = UIID.LevelLayer;
    return { root, comp };
}

function gridOf(root: Node): Node {
    const grid = root.getChildByPath('ndTop/ndListView/grid');
    assert.ok(grid, '找不到 grid 节点');
    return grid!;
}

function pageLabelOf(root: Node): Label {
    const label = root.getChildByPath('ndTop/ndPagination/labPage')?.getComponent(Label);
    assert.ok(label, '找不到分页标签 labPage');
    return label!;
}

test('onAdded 渲染第 1 页 12 个关卡、第 1 关名称来自 levelconfig、分页标签 1 / 27', () => {
    const { root, comp } = createLevelNode();
    comp.onAdded();

    const grid = gridOf(root);
    assert.equal(grid.children.length, 12);
    assert.equal(grid.getComponent(Layout)!.type, Layout.Type.GRID);
    assert.equal(root.getChildByName('ndItem')!.active, false);
    assert.equal(root.getChildByPath('ndTop/ndListView')!.getComponent(Mask)!.enabled, false);
    assert.equal(pageLabelOf(root).string, '1 / 27');

    const first = grid.children[0];
    assert.equal(first.getChildByName('labLevel')!.getComponent(Label)!.string, '第1关');
    assert.equal(first.getChildByName('labName')!.getComponent(Label)!.string, '我的书房');
    assert.equal(grid.children[11].getChildByName('labLevel')!.getComponent(Label)!.string, '第12关');

    const prev = root.getChildByPath('ndTop/ndPagination/btnPrev')!;
    const next = root.getChildByPath('ndTop/ndPagination/btnNext')!;
    assert.equal(prev.getComponent(Button)!.interactable, false);
    assert.equal(prev.getComponent(UIOpacity)!.opacity, 130);
    assert.equal(next.getComponent(Button)!.interactable, true);
    assert.equal(next.getComponent(UIOpacity)!.opacity, 255);
});

test('解锁状态与星级：已解锁项显示完整信息，未解锁项显示锁定样式', () => {
    UserData.instance.data.levelStars = { 1: 2 };
    const { root, comp } = createLevelNode();
    comp.onAdded();

    const grid = gridOf(root);
    const unlocked = grid.children[0];
    const locked = grid.children[1];

    assert.equal(unlocked.getChildByName('imgBg')!.active, true);
    assert.equal(unlocked.getChildByName('imgBg1')!.active, false);
    assert.equal(unlocked.getChildByName('imgTitleBg')!.active, true);
    assert.equal(unlocked.getChildByName('imgTitleBg1')!.active, false);
    assert.equal(unlocked.getChildByName('imgNew')!.active, false);
    assert.equal(unlocked.getChildByName('ndStar')!.active, true);
    assert.equal(unlocked.getChildByName('img_time')!.active, true);
    assert.equal(unlocked.getChildByName('labName')!.active, true);
    assert.equal(unlocked.getChildByName('labTime')!.active, true);
    assert.equal(unlocked.getChildByPath('ndStar/imgStar12')!.active, true);
    assert.equal(unlocked.getChildByPath('ndStar/imgStar22')!.active, true);
    assert.equal(unlocked.getChildByPath('ndStar/imgStar32')!.active, false);

    assert.equal(locked.getChildByName('imgBg')!.active, false);
    assert.equal(locked.getChildByName('imgBg1')!.active, true);
    assert.equal(locked.getChildByName('imgTitleBg')!.active, false);
    assert.equal(locked.getChildByName('imgTitleBg1')!.active, true);
    assert.equal(locked.getChildByName('imgNew')!.active, true);
    assert.equal(locked.getChildByName('ndStar')!.active, false);
    assert.equal(locked.getChildByName('img_time')!.active, false);
    assert.equal(locked.getChildByName('labName')!.active, false);
    assert.equal(locked.getChildByName('labTime')!.active, false);
});

test('点击已解锁关卡消耗 1 体力并打开 GameLayer、关闭 LevelLayer/HomeLayer；点击未解锁关卡 toast 提示', async () => {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const toasts: string[] = [];
    let energyEvents = 0;
    const onEnergy = () => {
        energyEvents++;
    };
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    const originalToast = lm.toast.bind(lm);
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    EventManager.instance.on(GameEvent.ENERGY_CHANGED, onEnergy);
    try {
        const { root, comp } = createLevelNode();
        comp.onAdded();
        const grid = gridOf(root);

        grid.children[0].emit(Button.EventType.CLICK);
        await waitFor(() => opened.length === 1 && closed.length === 2, '点击已解锁关卡未完成跳转');
        assert.deepEqual(opened, [{ id: UIID.GameLayer, params: { level: 1 } }]);
        assert.deepEqual(closed, [UIID.LevelLayer, UIID.HomeLayer]);
        assert.equal(UserData.instance.data.energy, 4);
        assert.equal(energyEvents, 1);

        // 重新渲染后点击锁定关卡
        comp.onAdded();
        gridOf(root).children[1].emit(Button.EventType.CLICK);
        await waitFor(() => toasts.length === 1, '未提示前置关卡');
        assert.deepEqual(toasts, ['请先通关前置关卡']);
        assert.equal(opened.length, 1);
        assert.equal(UserData.instance.data.energy, 4);
    } finally {
        EventManager.instance.off(GameEvent.ENERGY_CHANGED, onEnergy);
        lm.open = originalOpen;
        lm.close = originalClose;
        lm.toast = originalToast;
    }
});

test('体力为 0 时点击已解锁关卡打开 AddEnergyPopup，不进入关卡也不关闭当前页', async () => {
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
        const { root, comp } = createLevelNode();
        comp.onAdded();
        UserData.instance.data.energy = 0;

        gridOf(root).children[0].emit(Button.EventType.CLICK);
        await waitFor(() => opened.length === 1, '体力不足未打开加体力弹窗');

        assert.deepEqual(opened, [{ id: UIID.AddEnergyPopup, params: undefined }]);
        assert.deepEqual(closed, []);
        assert.equal(UserData.instance.data.energy, 0);
    } finally {
        lm.open = originalOpen;
        lm.close = originalClose;
    }
});

test('选关页音效：翻页与关闭播放 clickButton，锁定关卡提示前播放 clickError', async () => {
    const lm = LayerManager.instance;
    const toasts: string[] = [];
    const closed: UIID[] = [];
    const originalToast = lm.toast.bind(lm);
    const originalClose = lm.close.bind(lm);
    lm.toast = (async (message: string) => {
        toasts.push(message);
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        const { root, comp } = createLevelNode();
        AudioManager.instance.init(root);
        comp.onAdded();

        const next = root.getChildByPath('ndTop/ndPagination/btnNext')!;
        next.emit(Button.EventType.CLICK);
        await waitFor(
            () => ((AudioManager.instance as any)._effectSource as any).oneShotCalls.length >= 1,
            '翻页未播放音效'
        );

        gridOf(root).children[1].emit(Button.EventType.CLICK);
        await waitFor(() => toasts.length === 1, '锁定关卡未提示');
        await waitFor(
            () => ((AudioManager.instance as any)._effectSource as any).oneShotCalls.length >= 2,
            '锁定关卡未播放错误音效'
        );

        root.getChildByPath('ndTop/btnExit')!.emit(Node.EventType.TOUCH_END);
        await waitFor(
            () => ((AudioManager.instance as any)._effectSource as any).oneShotCalls.length >= 3,
            '关闭按钮未播放音效'
        );
        const clips = ((AudioManager.instance as any)._effectSource as any).oneShotCalls.map(
            (call) => call.clip.name
        );
        assert.deepEqual(clips, ['sound/clickButton', 'sound/clickError', 'sound/clickButton']);
        assert.deepEqual(toasts, ['请先通关前置关卡']);
        assert.deepEqual(closed, [UIID.LevelLayer]);
    } finally {
        lm.toast = originalToast;
        lm.close = originalClose;
    }
});

test('上一页/下一页边界与翻页内容正确', async () => {
    const { root, comp } = createLevelNode();
    comp.onAdded();
    const all = ConfigLoader.getLevelConfigs();

    const prev = root.getChildByPath('ndTop/ndPagination/btnPrev')!;
    const next = root.getChildByPath('ndTop/ndPagination/btnNext')!;

    // 第一页点上一页无效
    prev.emit(Button.EventType.CLICK);
    assert.equal(pageLabelOf(root).string, '1 / 27');

    next.emit(Button.EventType.CLICK);
    assert.equal(pageLabelOf(root).string, '2 / 27');
    const gridPage2 = gridOf(root);
    assert.equal(gridPage2.children.length, 12);
    assert.equal(gridPage2.children[0].getChildByName('labLevel')!.getComponent(Label)!.string, '第13关');
    assert.equal(gridPage2.children[0].getChildByName('labName')!.getComponent(Label)!.string, all[12].name);
    assert.equal(prev.getComponent(Button)!.interactable, true);

    prev.emit(Button.EventType.CLICK);
    assert.equal(pageLabelOf(root).string, '1 / 27');
    assert.equal(gridOf(root).children[0].getChildByName('labLevel')!.getComponent(Label)!.string, '第1关');

    // 最后一页点下一页无效
    for (let i = 0; i < 30; i++) {
        next.emit(Button.EventType.CLICK);
    }
    assert.equal(pageLabelOf(root).string, '27 / 27');
    next.emit(Button.EventType.CLICK);
    assert.equal(pageLabelOf(root).string, '27 / 27');
});

test('初始页按 currentLevel 定位（currentLevel=13 → 第 2 页）', () => {
    UserData.instance.data.currentLevel = 13;
    const { root, comp } = createLevelNode();
    comp.onAdded();

    assert.equal(pageLabelOf(root).string, '2 / 27');
    assert.equal(gridOf(root).children[0].getChildByName('labLevel')!.getComponent(Label)!.string, '第13关');
});

test('btnExit 触发 closeSelf 并播放音效，btnDetail 打开 StarStandardPopup', async () => {
    const lm = LayerManager.instance;
    const closed: UIID[] = [];
    const opened: Array<{ id: UIID; params: any }> = [];
    const originalClose = lm.close.bind(lm);
    const originalOpen = lm.open.bind(lm);
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    lm.open = (async (id: UIID, params?: any) => {
        opened.push({ id, params });
        return null;
    }) as any;
    try {
        const { root, comp } = createLevelNode();
        comp.onAdded();

        root.getChildByPath('ndTop/btnDetail')!.emit(Node.EventType.TOUCH_END);
        await waitFor(() => opened.length === 1, 'btnDetail 未打开星级标准弹窗');
        assert.deepEqual(opened, [{ id: UIID.StarStandardPopup, params: undefined }]);

        root.getChildByPath('ndTop/btnExit')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(closed, [UIID.LevelLayer]);
    } finally {
        lm.close = originalClose;
        lm.open = originalOpen;
    }
});
