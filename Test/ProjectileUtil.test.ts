/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Node, Vec3 } from 'cc';
import { ProjectileUtil } from '../assets/scripts/game/ProjectileUtil';
import { resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

test('flyBezier：沿弧线飞向终点、缩放到目标比例，并在结束后回调一次', () => {
    const node = new Node('fly');
    const recorded: Array<{ x: number; y: number }> = [];
    const originalSetWorld = node.setWorldPosition.bind(node);
    node.setWorldPosition = ((x: any, y?: number, z?: number) => {
        if (x && typeof x === 'object') recorded.push({ x: x.x, y: x.y });
        else recorded.push({ x: x as number, y: y as number });
        originalSetWorld(x, y, z);
    }) as any;

    let done = 0;
    ProjectileUtil.flyBezier(node, new Vec3(0, 0, 0), new Vec3(100, 200, 0), 0.35, 120, 0.4, () => {
        done++;
    });

    assert.equal(done, 1);
    assert.ok(recorded.length >= 2);
    const mid = recorded[Math.floor((recorded.length - 1) / 2)];
    assert.ok(mid.x > 0 && mid.x < 100, `弧线中点 x 应在起终点之间，实际 ${mid.x}`);
    assert.ok(mid.y > 200, `弧线中点 y 应高于两端，实际 ${mid.y}`);

    const finalPos = node.getWorldPosition();
    assert.ok(Math.abs(finalPos.x - 100) < 1e-6);
    assert.ok(Math.abs(finalPos.y - 200) < 1e-6);
    assert.ok(Math.abs(node.scale.x - 0.4) < 1e-9);
    assert.ok(Math.abs(node.scale.y - 0.4) < 1e-9);
});

test('flyBezier：节点已销毁（isValid=false）时更新不抛错，回调仍执行一次', () => {
    const node = new Node('fly');
    (node as any)._destroyed = true;
    let done = 0;
    assert.doesNotThrow(() => {
        ProjectileUtil.flyBezier(node, new Vec3(0, 0, 0), new Vec3(50, 80, 0), 0.3, 90, 0.35, () => {
            done++;
        });
    });
    assert.equal(done, 1);
});
