/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Node, PolygonCollider2D, Rect, Sprite, UITransform, Vec2, Vec3 } from 'cc';
import { Part3Item } from '../assets/scripts/game/Part3Item';
import { makePart3ItemPrefab, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

function createItem(size = { width: 100, height: 80 }): { root: Node; comp: Part3Item; sprite: Sprite } {
    const root = new Node('item');
    root.addComponent(UITransform).setContentSize(size.width, size.height);
    const img = new Node('img');
    img.addComponent(UITransform).setContentSize(size.width, size.height);
    const sprite = img.addComponent(Sprite) as Sprite;
    root.addChild(img);
    const comp = root.addComponent(Part3Item) as Part3Item;
    return { root, comp, sprite };
}

function makeData(overrides: Record<string, any> = {}): any {
    return {
        instanceId: '103-2#0',
        type: '103',
        assetId: '103-2',
        x: 100,
        y: 50,
        scaleX: 1.5,
        scaleY: 0.8,
        angle: 30,
        ...overrides,
    };
}

test('init：记录数据、重置状态、设置位置/缩放/角度并解析 itemSprite（含缺省值）', () => {
    const { root, comp, sprite } = createItem();
    const data = makeData();
    comp.init(data);

    assert.equal(comp.itemData, data);
    assert.equal(comp.collected, false);
    assert.equal(comp.isBlocked, false);
    assert.equal(root.active, true);
    assert.equal(root.position.x, 100);
    assert.equal(root.position.y, 50);
    assert.equal(root.scale.x, 1.5);
    assert.equal(root.scale.y, 0.8);
    assert.equal(root.angle, 30);
    assert.equal(comp.itemSprite, sprite);
    assert.deepEqual(comp.hitPolygon, []);

    comp.collected = true;
    comp.isBlocked = true;
    comp.init(makeData({ x: 0, y: 0, scaleX: undefined, scaleY: undefined, angle: undefined }));
    assert.equal(comp.collected, false);
    assert.equal(comp.isBlocked, false);
    assert.equal(root.scale.x, 1);
    assert.equal(root.scale.y, 1);
    assert.equal(root.angle, 0);
});

test('init：子节点带 PolygonCollider2D（≥3 点）时读取多边形并记录 _polyTransform，否则为空数组', () => {
    const root = new Node('item');
    root.addComponent(UITransform).setContentSize(200, 150);
    const img = new Node('img');
    img.addComponent(UITransform).setContentSize(200, 150);
    img.addComponent(Sprite);
    const collider = img.addComponent(PolygonCollider2D) as PolygonCollider2D;
    collider.points = [new Vec2(-50, -50), new Vec2(50, -50), new Vec2(50, 50), new Vec2(-50, 50)];
    root.addChild(img);
    const comp = root.addComponent(Part3Item) as Part3Item;
    comp.init(makeData({ x: 0, y: 0 }));
    assert.equal(comp.hitPolygon.length, 4);
    assert.equal(comp.hitPolygon[0].x, -50);
    assert.equal((comp as any)._polyTransform, img.getComponent(UITransform));

    // 点数不足 3 视为没有多边形
    collider.points = [new Vec2(0, 0), new Vec2(10, 0)];
    comp.init(makeData({ x: 0, y: 0 }));
    assert.deepEqual(comp.hitPolygon, []);
    assert.equal((comp as any)._polyTransform, null);
});

test('hitTest：未收集按矩形/多边形命中；collected 或 active=false 或无 UITransform 返回 false', () => {
    const { root, comp } = createItem({ width: 100, height: 80 });
    comp.init(makeData({ x: 100, y: 50, scaleX: 1, scaleY: 1, angle: 0 }));

    assert.equal(comp.hitTest(new Vec3(100, 50, 0)), true);
    assert.equal(comp.hitTest(new Vec3(140, 50, 0)), true);
    assert.equal(comp.hitTest(new Vec3(151, 50, 0)), false);

    comp.collected = true;
    assert.equal(comp.hitTest(new Vec3(100, 50, 0)), false);
    comp.collected = false;
    root.active = false;
    assert.equal(comp.hitTest(new Vec3(100, 50, 0)), false);
    root.active = true;

    // 无任何 UITransform：即使有 Sprite 也返回 false
    const noTf = new Node('no-tf');
    const img = new Node('img');
    img.addComponent(Sprite);
    noTf.addChild(img);
    const noTfComp = noTf.addComponent(Part3Item) as Part3Item;
    noTfComp.init(makeData({ x: 0, y: 0 }));
    assert.equal(noTfComp.hitTest(new Vec3(0, 0, 0)), false);
});

test('hitTest：多边形命中时矩形内但多边形外的透明角落不命中', () => {
    const prefab = makePart3ItemPrefab({ width: 200, height: 150 }, [
        { x: -50, y: -50 },
        { x: 50, y: -50 },
        { x: 50, y: 50 },
        { x: -50, y: 50 },
    ]);
    const node = prefab.build();
    const comp = node.getComponent(Part3Item) as Part3Item;
    comp.init(makeData({ x: 100, y: 50, scaleX: 1, scaleY: 1, angle: 0 }));

    // 节点中心（局部 0,0）在多边形内
    assert.equal(comp.hitTest(new Vec3(100, 50, 0)), true);
    // 局部 (80,0)：在 200x150 矩形内，但在 ±50 多边形外
    assert.equal(comp.hitTest(new Vec3(180, 50, 0)), false);
    // 局部 (20,20)：多边形内
    assert.equal(comp.hitTest(new Vec3(120, 70, 0)), true);
});

test('getWorldRect：返回内缩 14% 的包围盒；最小宽高不低于 4；collected/不可见返回 null', () => {
    const { root, comp } = createItem({ width: 100, height: 80 });
    comp.init(makeData({ x: 100, y: 50, scaleX: 1, scaleY: 1, angle: 0 }));

    const rect = comp.getWorldRect()!;
    assert.ok(rect instanceof Rect);
    assert.equal(rect.x, 50 + 100 * 0.14);
    assert.equal(rect.y, 10 + 80 * 0.14);
    assert.ok(Math.abs(rect.width - (100 - 28)) < 1e-9);
    assert.ok(Math.abs(rect.height - (80 - 22.4)) < 1e-9);
    assert.equal(rect.xMin, rect.x);
    assert.ok(Math.abs(rect.xMax - (rect.x + rect.width)) < 1e-9);

    // 极小尺寸：最小宽高钳制到 4
    const tiny = createItem({ width: 3, height: 3 });
    tiny.comp.init(makeData({ x: 0, y: 0, scaleX: 1, scaleY: 1, angle: 0 }));
    const tinyRect = tiny.comp.getWorldRect()!;
    assert.equal(tinyRect.width, 4);
    assert.equal(tinyRect.height, 4);

    comp.collected = true;
    assert.equal(comp.getWorldRect(), null);
    comp.collected = false;
    root.active = false;
    assert.equal(comp.getWorldRect(), null);
});

test('setBlocked：切换 isBlocked 并设置/恢复正常/灰色颜色；无 itemSprite 不报错', () => {
    const { comp, sprite } = createItem();
    comp.init(makeData({ x: 0, y: 0 }));
    comp.setBlocked(true);
    assert.equal(comp.isBlocked, true);
    assert.ok(sprite.color);
    assert.deepEqual(
        { r: sprite.color.r, g: sprite.color.g, b: sprite.color.b, a: sprite.color.a },
        { r: 170, g: 170, b: 170, a: 255 }
    );

    comp.setBlocked(false);
    assert.equal(comp.isBlocked, false);
    assert.deepEqual(
        { r: sprite.color.r, g: sprite.color.g, b: sprite.color.b, a: sprite.color.a },
        { r: 255, g: 255, b: 255, a: 255 }
    );

    const bare = new Node('bare');
    const bareComp = bare.addComponent(Part3Item) as Part3Item;
    bareComp.init(makeData({ x: 0, y: 0 }));
    assert.equal(bareComp.itemSprite, null);
    assert.doesNotThrow(() => bareComp.setBlocked(true));
    assert.equal(bareComp.isBlocked, true);
});

test('playBlockedShake：tween 推进后节点回到基准 x 与当前 y，不抛错', () => {
    const { root, comp } = createItem();
    comp.init(makeData({ x: 100, y: 50 }));
    root.setPosition(130, 70, 0);
    assert.doesNotThrow(() => comp.playBlockedShake());
    assert.equal(root.position.x, 100);
    assert.equal(root.position.y, 70);
});
