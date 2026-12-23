/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Layers, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { BoardView } from '../assets/scripts/game/BoardView';
import { ConfigLoader } from '../assets/scripts/core/ConfigLoader';
import { Part3Item } from '../assets/scripts/game/Part3Item';
import {
    bundleCalls,
    installDefaultBundleLoader,
    makeItemPrefab,
    resetMock,
    waitFor,
} from './helpers';

beforeEach(() => {
    resetMock();
});

function createBoard(): {
    boardNode: Node;
    view: BoardView;
    contentRoot: Node;
    bgSprite: Sprite;
    itemsContainer: Node;
} {
    const boardNode = new Node('Board');
    boardNode.layer = Layers.Enum.UI_2D;
    boardNode.addComponent(UITransform).setContentSize(720, 1560);
    const view = boardNode.addComponent(BoardView) as BoardView;

    const contentRoot = new Node('imgBg');
    contentRoot.addComponent(UITransform).setContentSize(720, 1560);
    const bgSprite = contentRoot.addComponent(Sprite);
    const itemsContainer = new Node('items');
    contentRoot.addChild(itemsContainer);
    boardNode.addChild(contentRoot);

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

test('注入原版节点后 buildBoard：加载背景、应用 contain 缩放与 bgPosX，生成全部 Part3Item 并绑定点击', async () => {
    installDefaultBundleLoader();
    const { view, contentRoot, bgSprite, itemsContainer } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));

    const level = await ConfigLoader.loadLevel(1);
    await view.buildBoard(level);

    const requests = bgRequests();
    assert.equal(requests[0].bundle, 'assets_level');
    assert.equal(requests[0].path, 'texture/gamebg/1/spriteFrame');
    assert.ok(bgSprite.spriteFrame instanceof SpriteFrame);
    assert.deepEqual(
        { width: bgSprite.spriteFrame!.originalSize.width, height: bgSprite.spriteFrame!.originalSize.height },
        { width: 1220, height: 1560 }
    );

    const expectedScale = Math.min(720 / 1220, 1560 / 1560);
    assert.ok(Math.abs(contentRoot.scale.x - expectedScale) < 1e-9);
    assert.ok(Math.abs(contentRoot.scale.y - expectedScale) < 1e-9);
    assert.equal(contentRoot.position.x, 0);

    assert.equal(itemsContainer.children.length, 25);
    level.content.forEach((entry: any, index: number) => {
        const node = itemsContainer.children[index];
        assert.equal(node.name, entry.instanceId);
        assert.equal(node.position.x, entry.x);
        assert.equal(node.position.y, entry.y);
        assert.equal(node.scale.x, entry.scaleX ?? 1);
        assert.equal(node.scale.y, entry.scaleY ?? 1);
        assert.equal(node.angle, entry.angle ?? 0);
        assert.equal(node.layer, Layers.Enum.UI_2D);
        assert.equal(node.getSiblingIndex(), index);
        const comp = node.getComponent(Part3Item) as Part3Item;
        assert.ok(comp);
        assert.equal(comp.itemData?.instanceId, entry.instanceId);
        assert.equal(comp.itemData?.assetId, entry.assetId);
        assert.equal(comp.collected, false);
    });
    assert.equal(view.getActiveItems().length, 25);

    const targetNode = itemsContainer.getChildByName('100-3#6')!;
    targetNode.emit(Node.EventType.TOUCH_END);
    itemsContainer.getChildByName('100-3#7')!.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['100-3#6', '100-3#7']);

    const rootTransform = targetNode.getComponent(UITransform)!;
    assert.deepEqual(
        { width: rootTransform.contentSize.width, height: rootTransform.contentSize.height },
        { width: 200, height: 150 }
    );
});

test('buildBoard 应用 bgPosX，并按背景原始尺寸计算 contain 缩放', async () => {
    installDefaultBundleLoader({ bgSizes: { '7': { width: 1000, height: 2000 } } });
    const { view, contentRoot } = createBoard();

    await view.buildBoard(
        makeLevel({
            bg: '7',
            bgPosX: 25,
            content: [{ instanceId: '103-2#0', type: '103', assetId: '103-2', x: 1, y: 2 }],
        })
    );

    assert.equal(contentRoot.position.x, 25);
    const expectedScale = Math.min(720 / 1000, 1560 / 2000);
    assert.ok(Math.abs(contentRoot.scale.x - expectedScale) < 1e-9);
});

test('背景加载回退顺序：assets_level → assets_bundle → resources；全部失败仅告警不阻塞物品', async () => {
    installDefaultBundleLoader({ failBackgrounds: ['assets_level'] });
    const first = createBoard();
    await first.view.buildBoard(makeLevel({ content: [{ instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 }] }));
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
            makeLevel({
                bg: '2',
                content: [{ instanceId: 'x#0', type: '103', assetId: '103-2', x: 0, y: 0 }],
            })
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

test('物品加载顺序：assets_bundle 优先，缺失时回退 assets_items；第 2 关使用 assets_items', async () => {
    installDefaultBundleLoader();
    const first = createBoard();
    await first.view.buildBoard(await ConfigLoader.loadLevel(1));
    assert.equal(first.itemsContainer.children.length, 25);
    const firstCalls = bundleCalls().filter((call) => call.path.includes('prefab/type/103-2'));
    assert.deepEqual(
        firstCalls.map((call) => call.bundle),
        ['assets_bundle']
    );

    resetMock();
    installDefaultBundleLoader();
    const secondBoard = createBoard();
    await secondBoard.view.buildBoard(await ConfigLoader.loadLevel(2));
    assert.equal(secondBoard.itemsContainer.children.length, 39);
    const fallbackCalls = bundleCalls().filter((call) => call.path.includes('prefab/type/202-6'));
    assert.ok(fallbackCalls.length >= 2);
    assert.deepEqual(Array.from(new Set(fallbackCalls.map((call) => call.bundle))), ['assets_bundle', 'assets_items']);
});

test('预制体缺失时回退 texture/type SpriteFrame 建 Sprite 节点；全部缺失则跳过并告警', async () => {
    installDefaultBundleLoader({
        omitPrefabs: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
        spriteSizes: { '103-2': { width: 295, height: 326 } },
    });
    const first = createBoard();
    await first.view.buildBoard(
        makeLevel({
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 10, y: 20 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: 30, y: 40 },
            ],
        })
    );
    assert.equal(first.itemsContainer.children.length, 2);
    const spriteNode = first.itemsContainer.getChildByName('103-2#0')!;
    const transform = spriteNode.getComponent(UITransform)!;
    assert.deepEqual(
        { width: transform.contentSize.width, height: transform.contentSize.height },
        { width: 295, height: 326 }
    );
    assert.ok(spriteNode.getComponent(Sprite)?.spriteFrame instanceof SpriteFrame);
    assert.ok(spriteNode.getComponent(Part3Item));

    resetMock();
    installDefaultBundleLoader({
        omitPrefabs: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
        omitTextures: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
    });
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => warnings.push(args.join(' '));
    try {
        const second = createBoard();
        await second.view.buildBoard(
            makeLevel({
                content: [
                    { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 },
                    { instanceId: '422-1#1', type: '422', assetId: '422-1', x: 0, y: 0 },
                ],
            })
        );
        assert.deepEqual(
            second.itemsContainer.children.map((node) => node.name),
            ['422-1#1']
        );
        assert.ok(warnings.some((line) => line.includes('[BoardView] 缺少物品资源：103-2')));
    } finally {
        console.warn = originalWarn;
    }
});

test('removeItem：标记 collected、解绑点击且不销毁节点，getActiveItems 减少', async () => {
    installDefaultBundleLoader();
    const { view, itemsContainer } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(
        makeLevel({
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: 1, y: 1 },
            ],
        })
    );
    const node = itemsContainer.getChildByName('103-2#0')!;
    const comp = node.getComponent(Part3Item)!;
    assert.equal(view.getActiveItems().length, 2);

    view.removeItem(comp);
    assert.equal(comp.collected, true);
    assert.equal(view.getActiveItems().length, 1);
    assert.equal(node.isValid, true);
    assert.equal(itemsContainer.children.includes(node), true);

    node.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, []);
    itemsContainer.getChildByName('422-1#1')!.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['422-1#1']);
});

test('returnItemsToBoard：按原配置位置重建并追加置顶、可重新点击；重复与空列表处理', async () => {
    installDefaultBundleLoader();
    const { view, itemsContainer } = createBoard();
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));
    await view.buildBoard(
        makeLevel({
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 10, y: 20, scaleX: 2, scaleY: 0.5, angle: 30 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: -5, y: 6, scaleX: 1, scaleY: 1, angle: 0 },
            ],
        })
    );
    const original = itemsContainer.getChildByName('103-2#0')!;
    view.removeItem(original.getComponent(Part3Item)!);
    original.destroy();

    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => warnings.push(args.join(' '));
    try {
        const callsBefore = bundleCalls().length;
        await view.returnItemsToBoard([]);
        assert.equal(bundleCalls().length, callsBefore);

        await view.returnItemsToBoard([
            { instanceId: '103-2#0', type: '103', assetId: '103-2' },
            { instanceId: '422-1#1', type: '422', assetId: '422-1' },
        ]);
        assert.ok(warnings.some((line) => line.includes('物品节点已存在') && line.includes('422-1#1')));
    } finally {
        console.warn = originalWarn;
    }

    assert.deepEqual(
        itemsContainer.children.map((node) => node.name),
        ['422-1#1', '103-2#0']
    );
    const restored = itemsContainer.getChildByName('103-2#0')!;
    assert.equal(restored.getSiblingIndex(), 1);
    assert.equal(restored.position.x, 10);
    assert.equal(restored.position.y, 20);
    assert.equal(restored.scale.x, 2);
    assert.equal(restored.scale.y, 0.5);
    assert.equal(restored.angle, 30);
    const comp = restored.getComponent(Part3Item)!;
    assert.equal(comp.itemData?.instanceId, '103-2#0');
    assert.equal(comp.collected, false);
    restored.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0']);
});

test('returnItemsToBoard：无原始配置记录时在舞台中部随机位置生成不抛错', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const { view, itemsContainer } = createBoard();
    await view.buildBoard(makeLevel({ content: [] }));

    await view.returnItemsToBoard([{ instanceId: 'ghost#9', type: '103', assetId: '103-2' }]);
    assert.equal(itemsContainer.children.length, 1);
    const node = itemsContainer.getChildByName('ghost#9')!;
    assert.ok(node);
    assert.ok(node.position.x >= -220 && node.position.x <= 220);
    assert.ok(node.position.y >= -450 && node.position.y <= 70);
    assert.equal(node.scale.x, 1);
    assert.equal(node.angle, 0);
    assert.equal(node.getComponent(Part3Item)?.itemData?.instanceId, 'ghost#9');
});

test('returnItemsToBoard：异步加载期间再次 buildBoard 时旧恢复结果被丢弃', async () => {
    let delayRestore = false;
    installDefaultBundleLoader({
        delay: (_bundle: string, path: string) => (delayRestore && path === 'prefab/type/103-2' ? 80 : 0),
    });
    const { view, itemsContainer } = createBoard();
    await view.buildBoard(
        makeLevel({
            bg: '1',
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: 1, y: 1 },
            ],
        })
    );
    const node = itemsContainer.getChildByName('103-2#0')!;
    view.removeItem(node.getComponent(Part3Item)!);
    node.destroy();
    delayRestore = true;

    const restorePromise = view.returnItemsToBoard([{ instanceId: '103-2#0', type: '103', assetId: '103-2' }]);
    const rebuildPromise = view.buildBoard(
        makeLevel({
            bg: '2',
            content: [{ instanceId: '422-1#9', type: '422', assetId: '422-1', x: 2, y: 3 }],
        })
    );
    await Promise.all([restorePromise, rebuildPromise]);

    assert.deepEqual(
        itemsContainer.children.map((item) => item.name),
        ['422-1#9']
    );
});

test('并发保护：连续两次 buildBoard，旧关卡资源晚返回时不覆盖新关卡', async () => {
    installDefaultBundleLoader({
        bgSizes: {
            '1': { width: 1220, height: 1560 },
            '2': { width: 1000, height: 1560 },
        },
        delay: (_bundle: string, path: string) => (path === 'prefab/type/103-2' ? 80 : 0),
    });
    const { view, contentRoot, itemsContainer } = createBoard();

    const levelA = makeLevel({
        bg: '1',
        content: [{ instanceId: 'a#0', type: '103', assetId: '103-2', x: 0, y: 0 }],
    });
    const levelB = makeLevel({
        bg: '2',
        content: [{ instanceId: 'b#0', type: '102', assetId: '102-1', x: 1, y: 2 }],
    });

    const firstPromise = view.buildBoard(levelA);
    await waitFor(
        () => bundleCalls().some((call) => call.bundle === 'assets_bundle' && call.path === 'prefab/type/103-2'),
        '第一次 buildBoard 未开始加载物品'
    );
    const secondPromise = view.buildBoard(levelB);
    await Promise.all([firstPromise, secondPromise]);

    assert.deepEqual(
        itemsContainer.children.map((node) => node.name),
        ['b#0']
    );
    const expectedScale = Math.min(720 / 1000, 1560 / 1560);
    assert.ok(Math.abs(contentRoot.scale.x - expectedScale) < 1e-9);
    assert.ok(bgRequests().some((call) => call.bundle === 'assets_level' && call.path === 'texture/gamebg/2/spriteFrame'));
});

test('未注入节点时回退到组件自身创建内部节点仍可构建与点击', async () => {
    installDefaultBundleLoader({ prefabForMissing: true });
    const boardNode = new Node('Board');
    boardNode.addComponent(UITransform).setContentSize(720, 1560);
    const view = boardNode.addComponent(BoardView) as BoardView;
    const clicked: string[] = [];
    view.setOnItemClickListener((item) => clicked.push(item.itemData?.instanceId || ''));

    await view.buildBoard(
        makeLevel({
            content: [{ instanceId: '103-2#0', type: '103', assetId: '103-2', x: 3, y: 4 }],
        })
    );

    const fallbackRoot = boardNode.getChildByName('contentRoot')!;
    assert.ok(fallbackRoot);
    const items = fallbackRoot.getChildByName('items')!;
    assert.equal(items.children.length, 1);
    assert.equal(items.children[0].name, '103-2#0');
    items.children[0].emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0']);
    assert.ok(fallbackRoot.getChildByName('bg')!.getComponent(Sprite)!.spriteFrame instanceof SpriteFrame);
});

test('prefabFactory 可注入带 Part3Item 的物品预制体并调用 init', async () => {
    installDefaultBundleLoader({
        prefabForMissing: true,
        prefabFactory: (assetId: string) => makeItemPrefab(assetId, { componentFactories: [Part3Item] }),
    });
    const { view, itemsContainer } = createBoard();
    await view.buildBoard(
        makeLevel({
            content: [{ instanceId: '1-1#0', type: '1', assetId: '1-1', x: 5, y: 6, scaleX: 1.2, scaleY: 1.2, angle: 10 }],
        })
    );
    const item = itemsContainer.getChildByName('1-1#0')!;
    const comp = item.getComponent(Part3Item) as Part3Item;
    assert.ok(comp);
    assert.equal(comp.itemData?.instanceId, '1-1#0');
    assert.deepEqual({ x: item.position.x, y: item.position.y }, { x: 5, y: 6 });
    assert.equal(item.angle, 10);
});
