/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Graphics, Label, Layers, Node, UITransform } from 'cc';
import { BoardView } from '../scripts/BoardView';
import type { ContentConfig } from '../scripts/ConfigLoader';
import { makeItemPrefab, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
});

function createBoard(): { boardNode: Node; view: BoardView } {
    const boardNode = new Node('Board');
    const view = boardNode.addComponent(BoardView) as BoardView;
    return { boardNode, view };
}

function entry(overrides: Partial<ContentConfig> = {}): ContentConfig {
    return {
        instanceId: 'p1',
        type: 'pencil',
        assetId: 'pencil',
        x: 10,
        y: 20,
        ...overrides,
    };
}

function colorOf(graphics: Graphics, op: 'fill' | 'stroke'): { r: number; g: number; b: number; a: number } {
    const command = (graphics as any).commands.find((item: any) => item.op === op);
    assert.ok(command, `Graphics 缺少 ${op} 指令`);
    const color = command.color;
    return { r: color.r, g: color.g, b: color.b, a: color.a };
}

test('未 init 预制体时 buildBoard 抛出明确错误', () => {
    const { view } = createBoard();
    assert.throws(() => view.buildBoard([entry()]), /物品预制体尚未加载/);
});

test('按配置生成节点：数量、名称、坐标、默认缩放角度与 UI_2D 层级', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([
        entry({ instanceId: 'p1', x: -120, y: 100 }),
        entry({ instanceId: 'e1', type: 'eraser', assetId: 'eraser', x: -120, y: -100 }),
    ]);

    assert.equal(boardNode.children.length, 2);
    const [first, second] = boardNode.children;

    assert.equal(first.name, 'p1');
    assert.equal(first.parent, boardNode);
    assert.deepEqual(
        { x: first.position.x, y: first.position.y, z: first.position.z },
        { x: -120, y: 100, z: 0 }
    );
    assert.deepEqual(
        { x: first.scale.x, y: first.scale.y, z: first.scale.z },
        { x: 1, y: 1, z: 1 }
    );
    assert.equal(first.angle, 0);
    assert.equal(first.layer, Layers.Enum.UI_2D);
    assert.ok(first.getComponent(UITransform), '物品节点应保留预制体的 UITransform');

    assert.equal(second.name, 'e1');
    assert.deepEqual({ x: second.position.x, y: second.position.y }, { x: -120, y: -100 });
});

test('显式 scaleX / scaleY / angle 生效，缺省部分保持默认值', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([
        entry({
            instanceId: 'c1',
            type: 'candy',
            assetId: 'candy',
            x: -220,
            y: 80,
            scaleX: 1.15,
            scaleY: 0.9,
            angle: -12,
        }),
        entry({ instanceId: 'c2', type: 'candy', assetId: 'candy', scaleX: 0.5 }),
    ]);

    const [first, second] = boardNode.children;
    assert.deepEqual({ x: first.scale.x, y: first.scale.y }, { x: 1.15, y: 0.9 });
    assert.equal(first.angle, -12);
    assert.deepEqual({ x: second.scale.x, y: second.scale.y }, { x: 0.5, y: 1 });
    assert.equal(second.angle, 0);
});

test('相同外观的多个物品拥有互相独立的节点与组件实例', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([
        entry({ instanceId: 'p1' }),
        entry({ instanceId: 'p2' }),
        entry({ instanceId: 'p3' }),
    ]);

    const items = boardNode.children;
    assert.equal(items.length, 3);
    assert.equal(new Set(items).size, 3);
    assert.equal(new Set(items.map((node) => node.getComponent(Graphics))).size, 3);
    assert.deepEqual(
        items.map((node) => node.name),
        ['p1', 'p2', 'p3']
    );

    // 修改其中一个物品不影响其它物品
    items[0].setPosition(999, 999, 0);
    items[0].angle = 45;
    assert.deepEqual({ x: items[1].position.x, y: items[1].position.y }, { x: 10, y: 20 });
    assert.equal(items[1].angle, 0);
});

test('子节点顺序与配置顺序一致，靠后的物品显示在上层', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([
        entry({ instanceId: 'p1' }),
        entry({ instanceId: 'p2' }),
        entry({ instanceId: 'e1', type: 'eraser', assetId: 'eraser' }),
    ]);

    assert.deepEqual(
        boardNode.children.map((node) => node.name),
        ['p1', 'p2', 'e1']
    );
    boardNode.children.forEach((node, index) => {
        assert.equal(node.getSiblingIndex(), index);
    });
});

test('重复 buildBoard 会移除并销毁旧节点，不留残余在棋盘中', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([
        entry({ instanceId: 'p1' }),
        entry({ instanceId: 'p2' }),
        entry({ instanceId: 'e1', type: 'eraser', assetId: 'eraser' }),
        entry({ instanceId: 'r1', type: 'ruler', assetId: 'ruler' }),
    ]);
    const oldChildren = [...boardNode.children];
    assert.equal(oldChildren.length, 4);

    view.buildBoard([entry({ instanceId: 'c1', type: 'candy', assetId: 'candy' })]);

    assert.equal(boardNode.children.length, 1);
    assert.equal(boardNode.children[0].name, 'c1');
    for (const old of oldChildren) {
        assert.equal((old as any)._destroyed, true, `旧节点 ${old.name} 应被销毁`);
        assert.equal(old.parent, null);
        assert.ok(!boardNode.children.includes(old));
    }
});

test('buildBoard 传入空数组或空值时清空棋盘', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([entry({ instanceId: 'p1' })]);
    const firstOld = boardNode.children[0];

    view.buildBoard([]);
    assert.equal(boardNode.children.length, 0);
    assert.equal((firstOld as any)._destroyed, true);

    view.buildBoard([entry({ instanceId: 'p2' })]);
    const secondOld = boardNode.children[0];

    view.buildBoard(null as any);
    assert.equal(boardNode.children.length, 0);
    assert.equal((secondOld as any)._destroyed, true);
});

test('每个物品绘制圆角底板并按类型着色，未知类型回退灰色', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([
        entry({ instanceId: 'p1', type: 'pencil', assetId: 'pencil' }),
        entry({ instanceId: 'x1', type: 'mystery', assetId: 'mystery' }),
    ]);

    const [pencilNode, mysteryNode] = boardNode.children;

    const pencilGraphics = pencilNode.getComponent(Graphics)!;
    assert.ok(pencilGraphics);
    assert.deepEqual(
        (pencilGraphics as any).commands.map((item: any) => item.op),
        ['roundRect', 'fill', 'roundRect', 'stroke']
    );
    assert.deepEqual(colorOf(pencilGraphics, 'fill'), { r: 255, g: 214, b: 102, a: 255 });
    assert.deepEqual(colorOf(pencilGraphics, 'stroke'), { r: 80, g: 66, b: 52, a: 255 });

    const mysteryGraphics = mysteryNode.getComponent(Graphics)!;
    assert.deepEqual(colorOf(mysteryGraphics, 'fill'), { r: 205, g: 205, b: 205, a: 255 });
});

test('物品节点带 assetId 文本标签，字号与居中样式符合设计', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());

    view.buildBoard([entry({ instanceId: 'p1', assetId: 'pencil' })]);

    const item = boardNode.children[0];
    const labelNode = item.getChildByName('label');
    assert.ok(labelNode, '物品节点下应有 label 子节点');

    const label = labelNode.getComponent(Label)!;
    assert.ok(label);
    assert.equal(label.string, 'pencil');
    assert.equal(label.fontSize, 26);
    assert.equal(label.lineHeight, 32);
    assert.equal(label.horizontalAlign, Label.HorizontalAlign.CENTER);
    assert.equal(label.verticalAlign, Label.VerticalAlign.CENTER);
    assert.deepEqual(
        { r: label.color.r, g: label.color.g, b: label.color.b, a: label.color.a },
        { r: 60, g: 45, b: 30, a: 255 }
    );
    assert.equal(labelNode.layer, Layers.Enum.UI_2D);

    const transform = labelNode.getComponent(UITransform)!;
    assert.deepEqual(
        { width: transform.contentSize.width, height: transform.contentSize.height },
        { width: 134, height: 60 }
    );
});

// ===================== 第二阶段：点击与收集闭环 =====================

test('物品节点触发 TOUCH_END 时 onItemClick 收到自己的 instanceId', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());
    const clicked: string[] = [];
    view.onItemClick = (instanceId) => clicked.push(instanceId);

    view.buildBoard([
        entry({ instanceId: 'p1' }),
        entry({ instanceId: 'p2' }),
    ]);

    boardNode.children[0].emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['p1']);

    boardNode.children[1].emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['p1', 'p2']);

    // 未注入回调时点击不报错
    view.onItemClick = null;
    boardNode.children[0].emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['p1', 'p2']);
});

test('removeItem 移除并销毁指定节点并返回 true，重复或不存在返回 false', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());
    view.buildBoard([
        entry({ instanceId: 'p1' }),
        entry({ instanceId: 'p2' }),
    ]);

    const p1 = boardNode.getChildByName('p1')!;
    assert.ok(p1);

    assert.equal(view.removeItem('p1'), true);
    assert.equal(boardNode.getChildByName('p1'), null);
    assert.equal(boardNode.children.includes(p1), false);
    assert.equal((p1 as any)._destroyed, true);
    assert.equal(p1.parent, null);
    assert.deepEqual(
        boardNode.children.map((node) => node.name),
        ['p2']
    );

    assert.equal(view.removeItem('p1'), false);
    assert.equal(view.removeItem('missing'), false);
    assert.deepEqual(
        boardNode.children.map((node) => node.name),
        ['p2']
    );

    // 被移除节点不再触发点击回调
    const clicked: string[] = [];
    view.onItemClick = (instanceId) => clicked.push(instanceId);
    p1.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, []);
});

test('buildBoard 重建后旧节点点击不再触发回调，新节点正常回调', () => {
    const { boardNode, view } = createBoard();
    view.init(makeItemPrefab());
    const clicked: string[] = [];
    view.onItemClick = (instanceId) => clicked.push(instanceId);

    view.buildBoard([
        entry({ instanceId: 'p1' }),
        entry({ instanceId: 'p2' }),
    ]);
    const [oldP1, oldP2] = boardNode.children;

    oldP1.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['p1']);

    view.buildBoard([entry({ instanceId: 'c1', type: 'candy', assetId: 'candy' })]);
    assert.equal((oldP1 as any)._destroyed, true);
    assert.equal((oldP2 as any)._destroyed, true);
    assert.equal(boardNode.children.length, 1);

    oldP1.emit(Node.EventType.TOUCH_END);
    oldP2.emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['p1']);

    boardNode.children[0].emit(Node.EventType.TOUCH_END);
    assert.deepEqual(clicked, ['p1', 'c1']);
});
