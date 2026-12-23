/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { EditBox, Node } from 'cc';
import { StorageManager } from '../assets/scripts/core/StorageManager';
import { UserData } from '../assets/scripts/core/UserData';
import { GameLayer } from '../assets/scripts/layers/GameLayer';
import { GMLayer } from '../assets/scripts/layers/GMLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { makeNodeTree, resetMock } from './helpers';

beforeEach(() => {
    resetMock();
    UserData.instance.reset();
    LayerManager.instance.reset();
    (GameLayer as any).current = null;
});

afterEach(() => {
    (GameLayer as any).current = null;
});

function createGM(): { root: Node; comp: GMLayer } {
    const root = makeNodeTree('GMLayer', {
        children: {
            ndTool: {
                children: {
                    btnFinishLevel: {},
                    btnSelectLevel: {},
                    EditBox: { editBox: { string: '1' } },
                    btnShow: {},
                },
            },
            ndStatistic: {
                children: {
                    btnShow: {},
                },
            },
        },
    });
    const comp = root.addComponent(GMLayer) as GMLayer;
    comp.uiId = UIID.GMLayer;
    return { root, comp };
}

function stubLayer(): {
    opened: Array<{ id: UIID; params: any }>;
    closed: UIID[];
    toasts: string[];
    restore: () => void;
} {
    const lm = LayerManager.instance;
    const opened: Array<{ id: UIID; params: any }> = [];
    const closed: UIID[] = [];
    const toasts: string[] = [];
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
    return {
        opened,
        closed,
        toasts,
        restore: () => {
            lm.open = originalOpen;
            lm.close = originalClose;
            lm.toast = originalToast;
        },
    };
}

test('点击加体力按钮：体力 +5 并受 maxEnergy + 10 上限约束，toast 提示 GM: 体力 +5', () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createGM();
        comp.onAdded();
        const btn = root.getChildByPath('ndTool/btnShow')!;

        btn.emit(Node.EventType.TOUCH_END);
        assert.equal(UserData.instance.data.energy, 10);
        assert.deepEqual(stub.toasts, ['GM: 体力 +5']);
        assert.equal(StorageManager.getItem<any>('user_save_v1', {}).energy, 10);

        btn.emit(Node.EventType.TOUCH_END);
        assert.equal(UserData.instance.data.energy, 15);

        btn.emit(Node.EventType.TOUCH_END);
        assert.equal(UserData.instance.data.energy, 15);
        assert.equal(stub.toasts.length, 3);
    } finally {
        stub.restore();
    }
});

test('点击统计栏按钮关闭 GM 面板自身', () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createGM();
        comp.onAdded();
        root.getChildByPath('ndStatistic/btnShow')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.closed, [UIID.GMLayer]);
    } finally {
        stub.restore();
    }
});

test('跳关：关闭 GM/HomeLayer/LevelLayer 并以目标关卡打开 GameLayer，非法与越界输入被钳制', () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createGM();
        comp.onAdded();
        const editBox = root.getChildByPath('ndTool/EditBox')!.getComponent(EditBox)!;
        assert.ok(editBox);
        const btn = root.getChildByPath('ndTool/btnSelectLevel')!;

        const cases: Array<[string, number]> = [
            ['6', 6],
            ['abc', 1],
            ['999', 315],
            ['0', 1],
            ['-5', 1],
            ['12', 12],
        ];
        for (const [input, expected] of cases) {
            editBox.string = input;
            stub.opened.length = 0;
            stub.closed.length = 0;
            btn.emit(Node.EventType.TOUCH_END);
            assert.deepEqual(stub.closed, [UIID.GMLayer, UIID.HomeLayer, UIID.LevelLayer], `输入 ${input} 关闭顺序`);
            assert.deepEqual(stub.opened, [{ id: UIID.GameLayer, params: { level: expected } }], `输入 ${input} 跳关结果`);
        }
    } finally {
        stub.restore();
    }
});

test('直接通关：当前不在关卡中时 toast 提示且不关闭', () => {
    const stub = stubLayer();
    try {
        const { root, comp } = createGM();
        comp.onAdded();
        (GameLayer as any).current = null;
        root.getChildByPath('ndTool/btnFinishLevel')!.emit(Node.EventType.TOUCH_END);
        assert.deepEqual(stub.toasts, ['当前不在关卡中']);
        assert.deepEqual(stub.closed, []);
    } finally {
        stub.restore();
    }
});

test('直接通关：GameLayer.debugInstantWin 成功则调用一次并关闭自身；返回 false 不关闭', () => {
    const stub = stubLayer();
    try {
        let calls = 0;
        let result = true;
        (GameLayer as any).current = {
            debugInstantWin: () => {
                calls++;
                return result;
            },
        };
        const { root, comp } = createGM();
        comp.onAdded();
        const btn = root.getChildByPath('ndTool/btnFinishLevel')!;

        btn.emit(Node.EventType.TOUCH_END);
        assert.equal(calls, 1);
        assert.deepEqual(stub.closed, [UIID.GMLayer]);
        assert.deepEqual(stub.toasts, []);

        result = false;
        stub.closed.length = 0;
        btn.emit(Node.EventType.TOUCH_END);
        assert.equal(calls, 2);
        assert.deepEqual(stub.closed, []);
        assert.deepEqual(stub.toasts, []);
    } finally {
        stub.restore();
    }
});
