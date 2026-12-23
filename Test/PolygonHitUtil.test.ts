/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Node, UITransform, Vec2, Vec3 } from 'cc';
import { PolygonHitUtil } from '../assets/scripts/game/PolygonHitUtil';
import { resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

function v(x: number, y: number): Vec2 {
    return new (Vec2 as any)(x, y) as Vec2;
}

test('isPointInPolygon：正方形/三角形内外点、顶点数不足与凹多边形凹槽', () => {
    const square = [v(0, 0), v(10, 0), v(10, 10), v(0, 10)];
    assert.equal(PolygonHitUtil.isPointInPolygon(v(5, 5), square), true);
    assert.equal(PolygonHitUtil.isPointInPolygon(v(15, 5), square), false);
    assert.equal(PolygonHitUtil.isPointInPolygon(v(-1, 5), square), false);

    const triangle = [v(0, 0), v(10, 0), v(0, 10)];
    assert.equal(PolygonHitUtil.isPointInPolygon(v(2, 2), triangle), true);
    assert.equal(PolygonHitUtil.isPointInPolygon(v(8, 8), triangle), false);

    assert.equal(PolygonHitUtil.isPointInPolygon(v(5, 5), [v(0, 0), v(10, 0)]), false);
    assert.equal(PolygonHitUtil.isPointInPolygon(v(5, 5), []), false);

    // L 形凹多边形：右上凹槽中的点不算在内部
    const concave = [v(0, 0), v(10, 0), v(10, 4), v(4, 4), v(4, 10), v(0, 10)];
    assert.equal(PolygonHitUtil.isPointInPolygon(v(2, 8), concave), true);
    assert.equal(PolygonHitUtil.isPointInPolygon(v(6, 6), concave), false);
    assert.equal(PolygonHitUtil.isPointInPolygon(v(8, 3), concave), true);
});

test('hitTestNode：无多边形按 contentSize + anchor 矩形判断，支持自定义 anchor', () => {
    const node = new Node('hit');
    node.setPosition(100, 50, 0);
    const tf = node.addComponent(UITransform) as UITransform;
    tf.setContentSize(100, 80);
    tf.setAnchorPoint(0.5, 0.5);

    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(100, 50, 0), tf), true);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(140, 50, 0), tf), true);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(151, 50, 0), tf), false);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(100, 91, 0), tf), false);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(100, 49, 0), tf), true);

    tf.setAnchorPoint(0, 0);
    // 左下锚点：局部范围 [0,100] x [0,80]
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(100, 50, 0), tf), true);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(200, 130, 0), tf), true);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(99, 50, 0), tf), false);
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(201, 50, 0), tf), false);
});

test('hitTestNode：有多边形时仅多边形内命中，矩形内透明角落不命中', () => {
    const node = new Node('hit');
    node.setPosition(100, 50, 0);
    const tf = node.addComponent(UITransform) as UITransform;
    tf.setContentSize(100, 80);
    const polygon = [v(-20, -20), v(20, -20), v(20, 20), v(-20, 20)];

    // 中心命中（局部 0,0）
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(100, 50, 0), tf, polygon), true);
    // 局部 (30,0)：在矩形内但在多边形外
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(130, 50, 0), tf, polygon), false);
    // 局部 (-10,10) 在多边形内
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(90, 60, 0), tf, polygon), true);
});

test('hitTestNode：父级缩放与平移参与局部坐标转换', () => {
    const parent = new Node('parent');
    parent.setPosition(50, 20, 0);
    parent.setScale(2, 2, 1);
    const child = new Node('child');
    child.setPosition(10, 5, 0);
    const tf = child.addComponent(UITransform) as UITransform;
    tf.setContentSize(20, 20);
    parent.addChild(child);

    // child 世界位置 = (50 + 10*2, 20 + 5*2) = (70, 30)
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(70, 30, 0), tf), true);
    // 局部 x=15 -> 世界 x = 70 + 15*2 = 100（在 [-10,10]*2 外）
    assert.equal(PolygonHitUtil.hitTestNode(new Vec3(100, 30, 0), tf), false);
});
