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

function createBoard(): { boardNode: Node; view: BoardView } {
    const boardNode = new Node('Board');
    boardNode.layer = Layers.Enum.UI_2D;
    boardNode.addComponent(UITransform).setContentSize(720, 1560);
    const view = boardNode.addComponent(BoardView) as BoardView;
    return { boardNode, view };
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

function getStage(boardNode: Node): Node {
    const stage = boardNode.getChildByName('Stage');
    assert.ok(stage, 'Board 下应有 Stage 节点');
    return stage;
}

function getItems(boardNode: Node): Node {
    const items = getStage(boardNode).getChildByName('Items');
    assert.ok(items, 'Stage 下应有 Items 节点');
    return items;
}

function getBgSprite(boardNode: Node): Sprite {
    const bg = getStage(boardNode).getChildByName('Bg');
    assert.ok(bg, 'Stage 下应有 Bg 节点');
    const sprite = bg.getComponent(Sprite);
    assert.ok(sprite, 'Bg 节点应有 Sprite 组件');
    return sprite;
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

test('背景加载：优先 assets_level 的 texture/gamebg/<bg>，设置到 Bg 的 Sprite 并整体缩放', async () => {
    installDefaultBundleLoader();
    const { boardNode, view } = createBoard();

    await view.buildBoard(await ConfigLoader.loadLevel(1));

    const requests = bgRequests();
    assert.equal(requests[0].bundle, 'assets_level');
    assert.equal(requests[0].path, 'texture/gamebg/1/spriteFrame');

    const sprite = getBgSprite(boardNode);
    assert.ok(sprite.spriteFrame instanceof SpriteFrame);
    assert.deepEqual(
        { width: sprite.spriteFrame.originalSize.width, height: sprite.spriteFrame.originalSize.height },
        { width: 1220, height: 1560 }
    );

    const stage = getStage(boardNode);
    const expectedScale = Math.min(720 / 1220, 1560 / 1560);
    assert.ok(Math.abs(stage.scale.x - expectedScale) < 1e-9);
    assert.ok(Math.abs(stage.scale.y - expectedScale) < 1e-9);
    assert.deepEqual({ x: stage.position.x, y: stage.position.y }, { x: 0, y: 0 });
});

test('背景加载：assets_level 缺失时回退 assets_bundle:texture/bg/bg_<bg>', async () => {
    installDefaultBundleLoader({ failBackgrounds: ['assets_level'] });
    const { boardNode, view } = createBoard();

    await view.buildBoard(makeLevel({ bg: '1' }));

    const requests = bgRequests();
    assert.deepEqual(requests, [
        { bundle: 'assets_level', path: 'texture/gamebg/1/spriteFrame' },
        { bundle: 'assets_bundle', path: 'texture/bg/bg_1/spriteFrame' },
    ]);
    assert.ok(getBgSprite(boardNode).spriteFrame instanceof SpriteFrame);
});

test('背景加载：两级背景都缺失时回退 resources:texture/bg_start1，全部失败只告警不阻塞物品', async () => {
    installDefaultBundleLoader({ failBackgrounds: ['assets_level', 'assets_bundle'] });
    const { boardNode, view } = createBoard();

    await view.buildBoard(makeLevel({ bg: '2' }));

    let requests = bgRequests();
    assert.deepEqual(requests, [
        { bundle: 'assets_level', path: 'texture/gamebg/2/spriteFrame' },
        { bundle: 'assets_bundle', path: 'texture/bg/bg_2/spriteFrame' },
        { bundle: 'resources', path: 'texture/bg_start1/spriteFrame' },
    ]);
    assert.ok(getBgSprite(boardNode).spriteFrame instanceof SpriteFrame);

    // 全部失败：只 console.warn，不抛错
    resetMock();
    installDefaultBundleLoader({ failBackgrounds: ['assets_level', 'assets_bundle', 'resources'] });
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => warnings.push(args.join(' '));
    try {
        const second = createBoard();
        await second.view.buildBoard(
            makeLevel({
                bg: '1',
                content: [{ instanceId: 'x#0', type: '103', assetId: '103-2', x: 0, y: 0 }],
            })
        );
        const secondRequests = bgRequests();
        assert.deepEqual(
            secondRequests.map((item) => item.bundle),
            ['assets_level', 'assets_bundle', 'resources']
        );
        assert.equal(getBgSprite(second.boardNode).spriteFrame, null);
        assert.equal(getItems(second.boardNode).children.length, 1);
        assert.ok(warnings.some((line) => line.includes('[BoardView] 背景加载失败')));
    } finally {
        console.warn = originalWarn;
    }
});

test('真实第 1 关生成 25 个独立物品节点，名称/坐标/缩放/角度/顺序与配置一致', async () => {
    installDefaultBundleLoader();
    const { boardNode, view } = createBoard();
    const level = await ConfigLoader.loadLevel(1);

    await view.buildBoard(level);

    const items = getItems(boardNode);
    assert.equal(items.children.length, 25);
    level.content.forEach((entry: any, index: number) => {
        const node = items.children[index];
        assert.equal(node.name, entry.instanceId);
        assert.equal(node.position.x, entry.x);
        assert.equal(node.position.y, entry.y);
        assert.equal(node.scale.x, entry.scaleX ?? 1);
        assert.equal(node.scale.y, entry.scaleY ?? 1);
        assert.equal(node.angle, entry.angle ?? 0);
        assert.equal(node.layer, Layers.Enum.UI_2D);
        assert.equal(node.getSiblingIndex(), index);
    });

    // 重复素材 100-3 的两个独立实例
    const firstDup = items.getChildByName('100-3#6')!;
    const secondDup = items.getChildByName('100-3#7')!;
    assert.ok(firstDup && secondDup);
    assert.notEqual(firstDup, secondDup);
    assert.equal(firstDup.position.x, 115);
});

test('物品加载顺序：assets_bundle 优先，缺失时回退 assets_items，第 2 关使用 assets_items', async () => {
    installDefaultBundleLoader();
    const { boardNode, view } = createBoard();

    await view.buildBoard(await ConfigLoader.loadLevel(1));
    assert.equal(getItems(boardNode).children.length, 25);
    const firstCalls = bundleCalls().filter((call) => call.path.includes('prefab/type/103-2'));
    assert.deepEqual(
        firstCalls.map((call) => call.bundle),
        ['assets_bundle']
    );
    assert.equal(firstCalls[0].path, 'prefab/type/103-2');

    resetMock();
    installDefaultBundleLoader();
    const secondBoard = createBoard();
    await secondBoard.view.buildBoard(await ConfigLoader.loadLevel(2));
    assert.equal(getItems(secondBoard.boardNode).children.length, 39);
    const fallbackCalls = bundleCalls().filter((call) => call.path.includes('prefab/type/202-6'));
    assert.ok(fallbackCalls.length >= 2);
    assert.deepEqual(Array.from(new Set(fallbackCalls.map((call) => call.bundle))), ['assets_bundle', 'assets_items']);
});

test('预制体都缺失时回退 texture/type SpriteFrame 建 Sprite 节点，全部缺失则跳过并告警', async () => {
    installDefaultBundleLoader({
        omitPrefabs: { assets_bundle: ['103-2'], assets_items: ['103-2'] },
        spriteSizes: { '103-2': { width: 295, height: 326 } },
    });
    const { boardNode, view } = createBoard();

    await view.buildBoard(
        makeLevel({
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 10, y: 20 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: 30, y: 40 },
            ],
        })
    );

    const items = getItems(boardNode);
    assert.equal(items.children.length, 2);
    const spriteNode = items.getChildByName('103-2#0')!;
    assert.ok(spriteNode);
    const transform = spriteNode.getComponent(UITransform)!;
    assert.deepEqual(
        { width: transform.contentSize.width, height: transform.contentSize.height },
        { width: 295, height: 326 }
    );
    const sprite = spriteNode.getComponent(Sprite)!;
    assert.ok(sprite && sprite.spriteFrame instanceof SpriteFrame);
    const textureCalls = bundleCalls().filter((call) => call.path === 'texture/type/103-2/spriteFrame');
    assert.ok(textureCalls.length >= 1);
    assert.equal(textureCalls[textureCalls.length - 1].bundle, 'assets_bundle');

    // 全部缺失：跳过并告警，不生成占位节点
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
        const secondItems = getItems(second.boardNode);
        assert.deepEqual(
            secondItems.children.map((node) => node.name),
            ['422-1#1']
        );
        assert.ok(warnings.some((line) => line.includes('[BoardView] 缺少物品资源：103-2')));
    } finally {
        console.warn = originalWarn;
    }
});

test('物品根节点 UITransform 同步为子树真实尺寸并可触发 onItemClick', async () => {
    installDefaultBundleLoader();
    const { boardNode, view } = createBoard();
    const clicked: string[] = [];
    view.onItemClick = (instanceId) => clicked.push(instanceId);

    await view.buildBoard(await ConfigLoader.loadLevel(1));

    const items = getItems(boardNode);
    const node = items.getChildByName('100-3#6')!;
    assert.ok(node);
    const rootTransform = node.getComponent(UITransform)!;
    assert.ok(rootTransform.contentSize.width > 0);
    assert.ok(rootTransform.contentSize.height > 0);
    assert.deepEqual(
        { width: rootTransform.contentSize.width, height: rootTransform.contentSize.height },
        { width: 200, height: 150 }
    );

    node.emit(Node.EventType.TOUCH_END);
    items.getChildByName('100-3#7')!.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['100-3#6', '100-3#7']);

    // onItemClick 为空时点击不报错
    view.onItemClick = null;
    node.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['100-3#6', '100-3#7']);
});

test('Part3Item 最小实现初始化数据与节点摆放，BoardView 会调用预制体上的 init', async () => {
    const node = new Node('1-1');
    node.addChild(new Node('img'));
    const imgSprite = node.getChildByName('img')!.addComponent(Sprite);
    const part3 = node.addComponent(Part3Item) as Part3Item;
    const data = {
        instanceId: '1-1#0',
        type: '1',
        assetId: '1-1',
        x: 12,
        y: 34,
        scaleX: 2,
        scaleY: 0.5,
        angle: 30,
    };
    part3.init(data);
    assert.equal(part3.itemData, data);
    assert.equal(part3.collected, false);
    assert.equal(node.active, true);
    assert.deepEqual({ x: node.position.x, y: node.position.y }, { x: 12, y: 34 });
    assert.deepEqual({ x: node.scale.x, y: node.scale.y }, { x: 2, y: 0.5 });
    assert.equal(node.angle, 30);
    assert.equal(part3.itemSprite, imgSprite);

    resetMock();
    installDefaultBundleLoader({
        prefabForMissing: true,
        prefabFactory: (assetId: string) => makeItemPrefab(assetId, { componentFactories: [Part3Item] }),
    });
    const { boardNode, view } = createBoard();
    await view.buildBoard(
        makeLevel({
            content: [{ instanceId: '1-1#0', type: '1', assetId: '1-1', x: 5, y: 6, scaleX: 1.2, scaleY: 1.2, angle: 10 }],
        })
    );
    const item = getItems(boardNode).getChildByName('1-1#0')!;
    const comp = item.getComponent(Part3Item) as Part3Item;
    assert.ok(comp);
    assert.equal(comp.itemData?.instanceId, '1-1#0');
    assert.deepEqual({ x: item.position.x, y: item.position.y }, { x: 5, y: 6 });
    assert.equal(item.angle, 10);
});

test('重建销毁旧物品并解绑点击，removeItem 只移除指定节点，重复移除返回 false', async () => {
    installDefaultBundleLoader();
    const { boardNode, view } = createBoard();
    const clicked: string[] = [];
    view.onItemClick = (instanceId) => clicked.push(instanceId);

    await view.buildBoard(
        makeLevel({
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 },
                { instanceId: '202-6#1', type: '202', assetId: '202-6', x: 1, y: 1 },
            ],
        })
    );
    const items = getItems(boardNode);
    assert.deepEqual(
        items.children.map((node) => node.name),
        ['103-2#0', '202-6#1']
    );
    const first = items.getChildByName('103-2#0')!;
    const second = items.getChildByName('202-6#1')!;

    first.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0']);

    assert.equal(view.removeItem('103-2#0'), true);
    assert.equal(items.getChildByName('103-2#0'), null);
    assert.equal(items.children.includes(first), false);
    assert.equal((first as any)._destroyed, true);
    assert.equal(view.removeItem('103-2#0'), false);
    assert.equal(view.removeItem('not-exist'), false);
    first.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0']);

    // 重建后旧节点销毁且不再触发回调
    await view.buildBoard(
        makeLevel({
            content: [{ instanceId: '422-1#0', type: '422', assetId: '422-1', x: 2, y: 3 }],
        })
    );
    const newItems = getItems(boardNode);
    assert.deepEqual(
        newItems.children.map((node) => node.name),
        ['422-1#0']
    );
    assert.equal((second as any)._destroyed, true);
    second.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0']);

    newItems.children[0].emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0', '422-1#0']);
});

test('并发保护：连续两次 buildBoard，第一次加载未完成即发起第二次，最终只保留第二次结果', async () => {
    installDefaultBundleLoader({
        bgSizes: {
            '1': { width: 1220, height: 1560 },
            '2': { width: 1000, height: 1560 },
        },
        delay: (_bundle: string, path: string) => (path === 'prefab/type/103-2' ? 80 : 0),
    });
    const { boardNode, view } = createBoard();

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
    await secondPromise;

    const items = getItems(boardNode);
    await waitFor(() => items.children.length === 1 && items.children[0].name === 'b#0', '第二次 buildBoard 未完成');
    await firstPromise;

    assert.deepEqual(
        getItems(boardNode).children.map((node) => node.name),
        ['b#0']
    );
    const stage = getStage(boardNode);
    const expectedScale = Math.min(720 / 1000, 1560 / 1560);
    assert.ok(Math.abs(stage.scale.x - expectedScale) < 1e-9);
    assert.ok(bgRequests().some((call) => call.bundle === 'assets_level' && call.path === 'texture/gamebg/2/spriteFrame'));
});

// ===================== 第五阶段：restoreItems =====================

test('restoreItems：按原配置坐标/缩放/角度重建节点并追加置顶、绑定点击、调用 Part3Item.init', async () => {
    installDefaultBundleLoader({
        prefabForMissing: true,
        prefabFactory: (assetId: string) => makeItemPrefab(assetId, { componentFactories: [Part3Item] }),
    });
    const { boardNode, view } = createBoard();
    const clicked: string[] = [];
    view.onItemClick = (instanceId) => clicked.push(instanceId);

    await view.buildBoard(
        makeLevel({
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 10, y: 20, scaleX: 2, scaleY: 0.5, angle: 30 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: -5, y: 6, scaleX: 1, scaleY: 1, angle: 0 },
            ],
        })
    );
    const items = getItems(boardNode);
    assert.deepEqual(
        items.children.map((node) => node.name),
        ['103-2#0', '422-1#1']
    );

    assert.equal(view.removeItem('103-2#0'), true);
    await view.restoreItems([{ instanceId: '103-2#0', type: '103', assetId: '103-2' }]);

    assert.deepEqual(
        items.children.map((node) => node.name),
        ['422-1#1', '103-2#0']
    );
    const restored = items.getChildByName('103-2#0')!;
    assert.ok(restored);
    assert.equal(restored.getSiblingIndex(), 1);
    assert.equal(restored.position.x, 10);
    assert.equal(restored.position.y, 20);
    assert.equal(restored.scale.x, 2);
    assert.equal(restored.scale.y, 0.5);
    assert.equal(restored.angle, 30);
    const part3 = restored.getComponent(Part3Item) as Part3Item;
    assert.ok(part3);
    assert.equal(part3.itemData?.instanceId, '103-2#0');
    assert.equal(part3.itemData?.assetId, '103-2');

    restored.emit(Node.EventType.TOUCH_END);
    items.getChildByName('422-1#1')!.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['103-2#0', '422-1#1']);
});

test('restoreItems：未知 instanceId 与已存在节点跳过并告警；空列表不加载资源', async () => {
    installDefaultBundleLoader();
    const { boardNode, view } = createBoard();
    await view.buildBoard(
        makeLevel({
            content: [{ instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 }],
        })
    );

    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: any[]) => warnings.push(args.join(' '));
    try {
        const beforeCalls = bundleCalls().length;
        await view.restoreItems([]);
        assert.equal(bundleCalls().length, beforeCalls);

        await view.restoreItems([
            { instanceId: 'ghost#1', type: '1', assetId: '1-1' },
            { instanceId: '103-2#0', type: '103', assetId: '103-2' },
        ]);
        assert.ok(warnings.some((line) => line.includes('找不到原始配置') && line.includes('ghost#1')));
        assert.ok(warnings.some((line) => line.includes('物品节点已存在') && line.includes('103-2#0')));
        assert.deepEqual(
            getItems(boardNode).children.map((node) => node.name),
            ['103-2#0']
        );
    } finally {
        console.warn = originalWarn;
    }
});

test('restoreItems：异步加载期间再次 buildBoard 时旧恢复结果被丢弃', async () => {
    let delayRestore = false;
    installDefaultBundleLoader({
        delay: (_bundle: string, path: string) => (delayRestore && path === 'prefab/type/103-2' ? 80 : 0),
    });
    const { boardNode, view } = createBoard();
    await view.buildBoard(
        makeLevel({
            bg: '1',
            content: [
                { instanceId: '103-2#0', type: '103', assetId: '103-2', x: 0, y: 0 },
                { instanceId: '422-1#1', type: '422', assetId: '422-1', x: 1, y: 1 },
            ],
        })
    );
    assert.equal(view.removeItem('103-2#0'), true);
    delayRestore = true;

    const restorePromise = view.restoreItems([{ instanceId: '103-2#0', type: '103', assetId: '103-2' }]);
    const rebuildPromise = view.buildBoard(
        makeLevel({
            bg: '2',
            content: [{ instanceId: '422-1#9', type: '422', assetId: '422-1', x: 2, y: 3 }],
        })
    );
    await Promise.all([restorePromise, rebuildPromise]);

    assert.deepEqual(
        getItems(boardNode).children.map((node) => node.name),
        ['422-1#9']
    );
});
