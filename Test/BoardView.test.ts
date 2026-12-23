/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { AudioManager } from '../assets/scripts/core/AudioManager';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import { BoardView } from '../assets/scripts/game/BoardView';
import { Part3Item } from '../assets/scripts/game/Part3Item';
import {
    bundleCalls,
    installDefaultBundleLoader,
    makeMockTouch,
    makeMouseWheelEvent,
    makePart3ItemPrefab,
    makeTouchEvent,
    resetMock,
    waitFor,
} from './helpers';

function resetAudio(): any {
    const am: any = AudioManager.instance;
    am._musicSource = null;
    am._effectSource = null;
    am._clipCache.clear();
    return am;
}

beforeEach(() => {
    resetMock();
    resetAudio();
});

function createBoard(): {
    boardNode: Node;
    view: BoardView;
    contentRoot: Node;
    bgSprite: Sprite;
    itemsContainer: Node;
} {
    const boardNode = new Node('ndPart3');
    boardNode.addComponent(UITransform).setContentSize(720, 1560);

    const contentRoot = new Node('imgBg');
    contentRoot.addComponent(UITransform).setContentSize(1220, 1560);
    const bgSprite = contentRoot.addComponent(Sprite) as Sprite;
    const itemsContainer = new Node('items');
    itemsContainer.addComponent(UITransform).setContentSize(1220, 1560);
    contentRoot.addChild(itemsContainer);
    boardNode.addChild(contentRoot);

    const view = boardNode.addComponent(BoardView) as BoardView;
    view.contentRoot = contentRoot;
    view.bgSprite = bgSprite;
    view.itemsContainer = itemsContainer;
    return { boardNode, view, contentRoot, bgSprite, itemsContainer };
}

function makeLevel(overrides: Record<string, any> = {}): any {
    return {
        levelId: 1,
        levelName: '测试关卡',
        theme: 1,
        bg: '1',
        bgPosX: 0,
        activeOrderSlots: 2,
        basketCapacity: 5,
        orders: [],
        content: [],
        ...overrides,
    };
}

function itemEntry(id: string, type: string, assetId: string, x = 0, y = 0, extra: any = {}): any {
    return { instanceId: id, type, assetId, x, y, scaleX: 1, scaleY: 1, angle: 0, ...extra };
}

function tapBoard(boardNode: Node, x: number, y: number): void {
    boardNode.emit(Node.EventType.TOUCH_START, makeTouchEvent({ x, y }));
    boardNode.emit(Node.EventType.TOUCH_END, makeTouchEvent({ x, y }));
}

function dragBoard(boardNode: Node, opts: { from: { x: number; y: number }; dx: number; dy: number }): void {
    boardNode.emit(Node.EventType.TOUCH_START, makeTouchEvent(opts.from));
    const cur = { x: opts.from.x + opts.dx, y: opts.from.y + opts.dy };
    boardNode.emit(Node.EventType.TOUCH_MOVE, makeTouchEvent(cur, { x: opts.dx, y: opts.dy }));
    boardNode.emit(Node.EventType.TOUCH_END, makeTouchEvent(cur, { x: opts.dx, y: opts.dy }));
}

function bgRequests(): Array<{ bundle: string; path: string }> {
    return bundleCalls()
        .filter(
            (call) =>
                call.type === SpriteFrame &&
                (call.path.includes('/gamebg/') ||
                    call.path.startsWith('texture/bg/bg_') ||
                    call.path.startsWith('texture/bg_start1'))
        )
        .map((call) => ({ bundle: call.bundle, path: call.path }));
}

// ===================== 构建与资源加载 =====================

test('buildBoard：原图尺寸不改缩放（删除 contain）、应用 bgPosX、按顺序创建 Part3Item 且不绑定单节点 TOUCH_END', async () => {
    installDefaultBundleLoader();
    const { boardNode, view, contentRoot, bgSprite, itemsContainer } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));

    const level = makeLevel({
        bgPosX: 25,
        content: [
            itemEntry('103-2#0', '103', '103-2', -280, 0),
            itemEntry('422-1#1', '422', '422-1', 0, 200, { scaleX: 2, scaleY: 0.5, angle: 30 }),
            itemEntry('100-3#2', '100', '100-3', 280, 0),
        ],
    });
    await view.buildBoard(level);

    assert.equal(contentRoot.scale.x, 1);
    assert.equal(contentRoot.scale.y, 1);
    assert.equal(contentRoot.position.x, 25);
    assert.equal(bgSprite.spriteFrame instanceof SpriteFrame, true);
    assert.deepEqual(bgRequests(), [{ bundle: 'assets_level', path: 'texture/gamebg/1/spriteFrame' }]);

    assert.equal(itemsContainer.children.length, 3);
    level.content.forEach((entry: any, index: number) => {
        const node = itemsContainer.children[index];
        assert.equal(node.name, entry.instanceId);
        assert.equal(node.position.x, entry.x);
        assert.equal(node.position.y, entry.y);
        assert.equal(node.scale.x, entry.scaleX);
        assert.equal(node.scale.y, entry.scaleY);
        assert.equal(node.angle, entry.angle);
        const comp = node.getComponent(Part3Item)!;
        assert.ok(comp);
        assert.equal(comp.itemData?.instanceId, entry.instanceId);
        assert.equal(comp.collected, false);
        const touchListeners = (node as any)._listeners.get(Node.EventType.TOUCH_END);
        assert.ok(!touchListeners || touchListeners.length === 0, '物品节点不应再绑定 TOUCH_END');
    });
    assert.equal(view.getActiveItems().length, 3);

    // 物品节点自身 emit TOUCH_END 不再触发回调（点击统一由棋盘处理）
    itemsContainer.getChildByName('422-1#1')!.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, []);

    // 通过棋盘触摸事件点击第一件
    const firstPos = itemsContainer.children[0].getWorldPosition();
    tapBoard(boardNode, firstPos.x, firstPos.y);
    assert.deepEqual(clicked, ['103-2#0']);
});

test('背景回退顺序 assets_level → assets_bundle → resources；全部失败仅告警不阻塞物品', async () => {
    installDefaultBundleLoader({ failBackgrounds: ['assets_level'] });
    const first = createBoard();
    await first.view.buildBoard(makeLevel({ content: [itemEntry('103-2#0', '103', '103-2')] }));
    assert.deepEqual(bgRequests(), [
        { bundle: 'assets_level', path: 'texture/gamebg/1/spriteFrame' },
        { bundle: 'assets_bundle', path: 'texture/bg/bg_1/spriteFrame' },
    ]);
    assert.ok(first.bgSprite.spriteFrame instanceof SpriteFrame);

    resetMock();
    installDefaultBundleLoader({ failBackgrounds: ['assets_level', 'assets_bundle', 'resources'] });
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => warnings.push(args.join(' '));
    try {
        const second = createBoard();
        await second.view.buildBoard(
            makeLevel({ bg: '2', content: [itemEntry('x#0', '103', '103-2')] })
        );
        assert.deepEqual(
            bgRequests().map((item) => item.bundle),
            ['assets_level', 'assets_bundle', 'resources']
        );
        assert.equal(second.bgSprite.spriteFrame, null);
        assert.equal(second.itemsContainer.children.length, 1);
        assert.ok(warnings.some((line) => line.includes('[BoardView] 背景加载失败')));
    } finally {
        console.warn = originalWarn;
    }
});

test('资源回退：预制体优先 assets_bundle→assets_items，缺失回退贴图，全部缺失告警跳过', async () => {
    installDefaultBundleLoader({
        omitPrefabs: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
        omitTextures: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
    });
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => warnings.push(args.join(' '));
    try {
        const first = createBoard();
        await first.view.buildBoard(
            makeLevel({
                content: [
                    itemEntry('103-2#0', '103', '103-2'),
                    itemEntry('422-1#1', '422', '422-1'),
                ],
            })
        );
        assert.deepEqual(
            first.itemsContainer.children.map((node) => node.name),
            ['422-1#1']
        );
        assert.ok(warnings.some((line) => line.includes('[BoardView] 缺少物品资源：103-2')));
    } finally {
        console.warn = originalWarn;
    }

    resetMock();
    installDefaultBundleLoader({
        omitPrefabs: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
        spriteSizes: { '103-2': { width: 295, height: 326 } },
    });
    const second = createBoard();
    await second.view.buildBoard(makeLevel({ content: [itemEntry('103-2#0', '103', '103-2')] }));
    const node = second.itemsContainer.getChildByName('103-2#0')!;
    assert.ok(node);
    const tf = node.getComponent(UITransform)!;
    assert.deepEqual(
        { width: tf.contentSize.width, height: tf.contentSize.height },
        { width: 295, height: 326 }
    );
    assert.ok(node.getComponent(Sprite)!.spriteFrame instanceof SpriteFrame);
    assert.ok(node.getComponent(Part3Item));
    assert.ok(
        bundleCalls().some((call) => call.bundle === 'assets_bundle' && call.path === 'texture/type/103-2/spriteFrame')
    );
});

test('buildBoard 并发保护：连续两次调用，旧请求晚返回时被丢弃', async () => {
    installDefaultBundleLoader({
        delay: (_bundle: string, path: string) => (path === 'prefab/type/103-2' ? 80 : 0),
    });
    const { view, contentRoot, itemsContainer } = createBoard();
    const levelA = makeLevel({
        bgPosX: 10,
        content: [itemEntry('a#0', '103', '103-2')],
    });
    const levelB = makeLevel({
        bgPosX: 40,
        content: [itemEntry('b#0', '102', '102-1')],
    });

    const p1 = view.buildBoard(levelA);
    await waitFor(
        () => bundleCalls().some((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/type/103-2'),
        '第一次 buildBoard 未开始加载物品'
    );
    const p2 = view.buildBoard(levelB);
    await Promise.all([p1, p2]);

    assert.deepEqual(
        itemsContainer.children.map((node) => node.name),
        ['b#0']
    );
    assert.equal(contentRoot.position.x, 40);
    assert.equal(contentRoot.scale.x, 1);
});

test('未注入节点时回退创建内部 contentRoot/bg/items，构建后可点击', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const boardNode = new Node('ndPart3');
    boardNode.addComponent(UITransform).setContentSize(720, 1560);
    const view = boardNode.addComponent(BoardView) as BoardView;
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));

    await view.buildBoard(makeLevel({ content: [itemEntry('103-2#0', '103', '103-2', 0, 0)] }));

    const fallbackRoot = boardNode.getChildByName('contentRoot')!;
    assert.ok(fallbackRoot);
    assert.ok(fallbackRoot.getChildByName('bg')!.getComponent(Sprite)!.spriteFrame instanceof SpriteFrame);
    const items = fallbackRoot.getChildByName('items')!;
    assert.equal(items.children.length, 1);
    tapBoard(boardNode, 0, 0);
    assert.deepEqual(clicked, ['103-2#0']);
});

// ===================== 遮挡判定 =====================

test('遮挡判定：重叠达到 8% 时下层变灰不可点，上层正常；移走上层后下层恢复', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { view, itemsContainer } = createBoard();
    await view.buildBoard(
        makeLevel({
            content: [
                itemEntry('lower#0', '1', '103-2', 0, 0),
                itemEntry('upper#1', '2', '103-2', 50, 0),
            ],
        })
    );
    const lower = itemsContainer.getChildByName('lower#0')!.getComponent(Part3Item)!;
    const upper = itemsContainer.getChildByName('upper#1')!.getComponent(Part3Item)!;
    assert.equal(lower.isBlocked, true);
    assert.equal(upper.isBlocked, false);
    assert.equal(lower.itemSprite?.color?.r, 170);
    assert.equal(upper.itemSprite?.color?.r, 255);

    view.removeItem(upper);
    assert.equal(upper.collected, true);
    assert.equal(upper.isBlocked, false);
    assert.equal(lower.isBlocked, false);
    assert.equal(lower.itemSprite?.color?.r, 255);
    assert.deepEqual(
        view.getActiveItems().map((item) => item.itemData?.instanceId),
        ['lower#0']
    );
});

test('遮挡判定：重叠小于 8% 或仅边缘轻微接触不判遮挡；三件叠放逐层判断', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const first = createBoard();
    await first.view.buildBoard(
        makeLevel({
            content: [
                itemEntry('a#0', '1', '103-2', 0, 0),
                itemEntry('b#1', '2', '103-2', 140, 0),
            ],
        })
    );
    const a = first.itemsContainer.getChildByName('a#0')!.getComponent(Part3Item)!;
    const b = first.itemsContainer.getChildByName('b#1')!.getComponent(Part3Item)!;
    assert.equal(a.isBlocked, false);
    assert.equal(b.isBlocked, false);

    resetMock();
    installDefaultBundleLoader({ prefabForMissing: true });
    const second = createBoard();
    await second.view.buildBoard(
        makeLevel({
            content: [
                itemEntry('bottom#0', '1', '103-2', 0, 0),
                itemEntry('middle#1', '2', '103-2', 30, 0),
                itemEntry('top#2', '3', '103-2', 60, 0),
            ],
        })
    );
    const bottom = second.itemsContainer.getChildByName('bottom#0')!.getComponent(Part3Item)!;
    const middle = second.itemsContainer.getChildByName('middle#1')!.getComponent(Part3Item)!;
    const top = second.itemsContainer.getChildByName('top#2')!.getComponent(Part3Item)!;
    assert.equal(bottom.isBlocked, true);
    assert.equal(middle.isBlocked, true);
    assert.equal(top.isBlocked, false);

    second.view.removeItem(top);
    assert.equal(middle.isBlocked, false);
    assert.equal(bottom.isBlocked, true);
    second.view.removeItem(middle);
    assert.equal(bottom.isBlocked, false);
});

// ===================== 点击命中 / 遮挡点击 / 多边形 =====================

test('handleTap：重叠处只命中最上层；点空白无回调；被遮挡物品抖动并播放错误音效且不回调', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const first = createBoard();
    const clicked: string[] = [];
    first.view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await first.view.buildBoard(
        makeLevel({
            content: [
                itemEntry('lower#0', '1', '103-2', 0, 0),
                itemEntry('upper#1', '2', '103-2', 30, 0),
            ],
        })
    );
    tapBoard(first.boardNode, 0, 0);
    assert.deepEqual(clicked, ['upper#1']);
    tapBoard(first.boardNode, 1000, 1000);
    assert.deepEqual(clicked, ['upper#1']);

    resetMock();
    resetAudio();
    installDefaultBundleLoader({ prefabForMissing: true });
    const second = createBoard();
    AudioManager.instance.init(second.boardNode);
    const secondClicked: string[] = [];
    second.view.setOnItemClickListener((item) => secondClicked.push(item.itemData?.instanceId || ''));
    await second.view.buildBoard(
        makeLevel({
            content: [
                itemEntry('blocked#0', '1', '103-2', 0, 0),
                itemEntry('blocker#1', '2', '103-2', 80, 0),
            ],
        })
    );
    const blocked = second.itemsContainer.getChildByName('blocked#0')!.getComponent(Part3Item)!;
    assert.equal(blocked.isBlocked, true);
    let shakeCalls = 0;
    const originalShake = blocked.playBlockedShake.bind(blocked);
    blocked.playBlockedShake = () => {
        shakeCalls++;
        originalShake();
    };

    // (-50,0) 只落在被遮挡的下层物品上
    tapBoard(second.boardNode, -50, 0);
    assert.equal(shakeCalls, 1);
    assert.deepEqual(secondClicked, []);
    await waitFor(
        () =>
            ((AudioManager.instance as any)._effectSource as any).oneShotCalls.some(
                (call: any) => call.clip.name === 'sound/clickError'
            ),
        '被遮挡点击未播放错误音效'
    );
});

test('handleTap 使用 Part3Item 多边形命中：矩形内透明角落不触发，主体区域触发', async () => {
    installDefaultBundleLoader({
        prefabForMissing: true,
        prefabFactory: () =>
            makePart3ItemPrefab({ width: 200, height: 150 }, [
                { x: -50, y: -50 },
                { x: 50, y: -50 },
                { x: 50, y: 50 },
                { x: -50, y: 50 },
            ]),
    });
    const { boardNode, view } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(makeLevel({ content: [itemEntry('poly#0', '1', '103-2', 0, 0)] }));

    // 矩形内 (80,0) 但在 ±50 多边形外
    tapBoard(boardNode, 80, 0);
    assert.deepEqual(clicked, []);
    tapBoard(boardNode, 0, 0);
    assert.deepEqual(clicked, ['poly#0']);
});

// ===================== 拖拽 / 缩放 / 滚轮 / 边界 =====================

test('单指拖拽：移动超过 10px 平移棋盘且抬手不触发点击；移动 ≤10px 不移动并触发点击', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, contentRoot } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(makeLevel({ content: [itemEntry('item#0', '1', '103-2', 0, 0)] }));

    dragBoard(boardNode, { from: { x: 0, y: 0 }, dx: 20, dy: 0 });
    assert.equal(contentRoot.position.x, 20);
    assert.deepEqual(clicked, []);

    // 回到中心并做小于 10px 的轻点
    contentRoot.setPosition(0, 0, 0);
    boardNode.emit(Node.EventType.TOUCH_START, makeTouchEvent({ x: 0, y: 0 }));
    boardNode.emit(Node.EventType.TOUCH_MOVE, makeTouchEvent({ x: 5, y: 0 }, { x: 5, y: 0 }));
    boardNode.emit(Node.EventType.TOUCH_END, makeTouchEvent({ x: 0, y: 0 }));
    assert.equal(contentRoot.position.x, 0);
    assert.deepEqual(clicked, ['item#0']);
});

test('边界钳制：scale=1 时 x∈[-250,250]、y=0；scale=2 时 x∈[-860,860]、y∈[-780,780]', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { view, contentRoot } = createBoard();

    contentRoot.setPosition(500, 500, 0);
    view.clampRootPosition(contentRoot);
    assert.deepEqual({ x: contentRoot.position.x, y: contentRoot.position.y }, { x: 250, y: 0 });

    contentRoot.setPosition(-500, -500, 0);
    view.clampRootPosition(contentRoot);
    assert.deepEqual({ x: contentRoot.position.x, y: contentRoot.position.y }, { x: -250, y: 0 });

    contentRoot.setScale(2, 2, 1);
    contentRoot.setPosition(1000, 1000, 0);
    view.clampRootPosition(contentRoot);
    assert.deepEqual({ x: contentRoot.position.x, y: contentRoot.position.y }, { x: 860, y: 780 });

    contentRoot.setPosition(-1000, -1000, 0);
    view.clampRootPosition(contentRoot);
    assert.deepEqual({ x: contentRoot.position.x, y: contentRoot.position.y }, { x: -860, y: -780 });
});

test('拖拽超过边界时位置被钳制', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, contentRoot } = createBoard();
    await view.buildBoard(makeLevel({ content: [] }));

    dragBoard(boardNode, { from: { x: 0, y: 0 }, dx: 400, dy: 100 });
    assert.deepEqual({ x: contentRoot.position.x, y: contentRoot.position.y }, { x: 250, y: 0 });
});

test('双指缩放：按两指距离比例变化并钳制在 [1.0, 2.2]，同时钳制位置', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, contentRoot } = createBoard();
    await view.buildBoard(makeLevel({ content: [] }));

    boardNode.emit(
        Node.EventType.TOUCH_START,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(100, 0)])
    );
    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(200, 0)])
    );
    assert.ok(Math.abs(contentRoot.scale.x - 2) < 1e-9);

    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(300, 0)])
    );
    assert.ok(Math.abs(contentRoot.scale.x - 2.2) < 1e-9);

    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(100, 0)])
    );
    assert.ok(Math.abs(contentRoot.scale.x - 1) < 1e-9);

    // 把节点移到超界位置并再次触发同距离 pinch，触发 clamp
    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(300, 0)])
    );
    assert.ok(Math.abs(contentRoot.scale.x - 2.2) < 1e-9);
    contentRoot.setPosition(2000, 2000, 0);
    boardNode.emit(
        Node.EventType.TOUCH_START,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(100, 0)])
    );
    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(100, 0)])
    );
    const expectedMaxX = (1220 * 2.2 - 720) / 2;
    const expectedMaxY = (1560 * 2.2 - 1560) / 2;
    assert.ok(Math.abs(contentRoot.position.x - expectedMaxX) < 1e-6);
    assert.ok(Math.abs(contentRoot.position.y - expectedMaxY) < 1e-6);
});

test('鼠标滚轮：上滚放大、下滚缩小并钳制范围与位置', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, contentRoot } = createBoard();
    await view.buildBoard(makeLevel({ content: [] }));

    boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(1));
    assert.ok(Math.abs(contentRoot.scale.x - 1.08) < 1e-9);
    boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(-1));
    assert.ok(Math.abs(contentRoot.scale.x - 1) < 1e-9);

    for (let i = 0; i < 30; i++) {
        boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(1));
    }
    assert.ok(Math.abs(contentRoot.scale.x - 2.2) < 1e-9);

    contentRoot.setPosition(2000, 2000, 0);
    boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(1));
    const expectedMaxX = (1220 * 2.2 - 720) / 2;
    const expectedMaxY = (1560 * 2.2 - 1560) / 2;
    assert.ok(Math.abs(contentRoot.position.x - expectedMaxX) < 1e-6);
    assert.ok(Math.abs(contentRoot.position.y - expectedMaxY) < 1e-6);
});

test('交互守卫：锁定期间拖拽/缩放/滚轮/点击全部无效；解除后恢复', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, contentRoot } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(makeLevel({ content: [itemEntry('item#0', '1', '103-2', 0, 0)] }));

    view.setInteractionGuard(() => true);
    dragBoard(boardNode, { from: { x: 0, y: 0 }, dx: 30, dy: 0 });
    boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(1));
    boardNode.emit(
        Node.EventType.TOUCH_START,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(100, 0)])
    );
    boardNode.emit(
        Node.EventType.TOUCH_MOVE,
        makeTouchEvent([makeMockTouch(0, 0), makeMockTouch(200, 0)])
    );
    tapBoard(boardNode, 0, 0);

    assert.equal(contentRoot.position.x, 0);
    assert.equal(contentRoot.scale.x, 1);
    assert.deepEqual(clicked, []);

    view.setInteractionGuard(() => false);
    tapBoard(boardNode, 0, 0);
    assert.deepEqual(clicked, ['item#0']);
    dragBoard(boardNode, { from: { x: 0, y: 0 }, dx: 20, dy: 0 });
    assert.equal(contentRoot.position.x, 20);
});

// ===================== 退回物品、销毁 =====================

test('returnItemsToBoard：随机位置生成、刷新遮挡、可点击；重复 instanceId 跳过、空数组无操作', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, itemsContainer } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(makeLevel({ content: [itemEntry('existing#0', '1', '103-2', 0, -190)] }));

    const originalRandom = Math.random;
    Math.random = () => 0.5;
    try {
        const callsBefore = bundleCalls().length;
        await view.returnItemsToBoard([]);
        assert.equal(bundleCalls().length, callsBefore);

        await view.returnItemsToBoard([{ instanceId: 'returned#1', type: '2', assetId: '422-1' }]);
    } finally {
        Math.random = originalRandom;
    }

    assert.equal(itemsContainer.children.length, 2);
    const returnedNode = itemsContainer.getChildByName('returned#1')!;
    assert.ok(returnedNode);
    assert.equal(returnedNode.position.x, 0);
    assert.equal(returnedNode.position.y, -190);
    assert.equal(returnedNode.scale.x, 1);
    assert.equal(returnedNode.angle, 0);
    const returnedComp = returnedNode.getComponent(Part3Item)!;
    assert.deepEqual(returnedComp.itemData, {
        instanceId: 'returned#1',
        type: '2',
        assetId: '422-1',
        x: 0,
        y: -190,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
    });
    assert.equal(view.getActiveItems().length, 2);

    // 新物品压在 existing 上（上层 index 更大），existing 变灰
    const existingComp = itemsContainer.getChildByName('existing#0')!.getComponent(Part3Item)!;
    assert.equal(existingComp.isBlocked, true);
    assert.equal(returnedComp.isBlocked, false);
    assert.equal(existingComp.itemSprite?.color?.r, 170);

    tapBoard(boardNode, 0, -190);
    assert.deepEqual(clicked, ['returned#1']);

    // 重复 instanceId 跳过
    await view.returnItemsToBoard([{ instanceId: 'existing#0', type: '1', assetId: '103-2' }]);
    assert.equal(itemsContainer.children.length, 2);
});

test('returnItemsToBoard：异步加载期间 rebuild 时旧恢复结果被丢弃', async () => {
    let delayRestore = false;
    installDefaultBundleLoader({
        prefabForMissing: true,
        delay: (_bundle: string, path: string) => (delayRestore && path === 'prefab/type/422-1' ? 80 : 0),
    });
    const { view, itemsContainer } = createBoard();
    await view.buildBoard(
        makeLevel({ content: [itemEntry('existing#0', '1', '103-2', 0, 0)] })
    );
    delayRestore = true;

    const restorePromise = view.returnItemsToBoard([
        { instanceId: 'returned#1', type: '2', assetId: '422-1' },
    ]);
    const rebuildPromise = view.buildBoard(
        makeLevel({ content: [itemEntry('next#0', '3', '100-3', 0, 0)] })
    );
    await Promise.all([restorePromise, rebuildPromise]);

    assert.deepEqual(
        itemsContainer.children.map((node) => node.name),
        ['next#0']
    );
});

test('已飞走销毁的物品节点（组件 node 置空）参与遮挡刷新时不报错', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, itemsContainer } = createBoard();
    await view.buildBoard(
        makeLevel({
            content: [
                itemEntry('lower#0', '1', '103-2', 0, 0),
                itemEntry('upper#1', '2', '103-2', 50, 0),
            ],
        })
    );
    const lower = itemsContainer.getChildByName('lower#0')!.getComponent(Part3Item)!;
    const upperNode = itemsContainer.getChildByName('upper#1')!;
    const upper = upperNode.getComponent(Part3Item)!;
    assert.equal(lower.isBlocked, true);

    view.removeItem(upper);
    // 模拟 Cocos 销毁飞行节点后组件 node 被置空
    upperNode.destroy();
    (upper as any).node = null;

    assert.doesNotThrow(() => view.refreshOcclusionState());
    assert.equal(lower.isBlocked, false);
    assert.deepEqual(
        view.getActiveItems().map((item) => item.itemData?.instanceId),
        ['lower#0']
    );

    assert.doesNotThrow(() => tapBoard(boardNode, 0, 0));
});

test('onDestroy 注销输入监听后拖拽/滚轮/点击不再生效', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { boardNode, view, contentRoot } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(makeLevel({ content: [itemEntry('item#0', '1', '103-2', 0, 0)] }));

    (view as any).onDestroy();
    dragBoard(boardNode, { from: { x: 0, y: 0 }, dx: 30, dy: 0 });
    boardNode.emit(Node.EventType.MOUSE_WHEEL, makeMouseWheelEvent(1));
    tapBoard(boardNode, 0, 0);

    assert.equal(contentRoot.position.x, 0);
    assert.equal(contentRoot.scale.x, 1);
    assert.deepEqual(clicked, []);
});
