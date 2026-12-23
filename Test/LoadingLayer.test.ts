/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Label, Node, ProgressBar } from 'cc';
import { LoadingLayer } from '../assets/scripts/layers/LoadingLayer';
import { UIID } from '../assets/scripts/ui/GameUIConfig';
import { LayerManager } from '../assets/scripts/ui/LayerManager';
import { installDefaultBundleLoader, resetMock } from './helpers';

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

beforeEach(() => {
    resetMock();
    LayerManager.instance.reset();
});

function createLoadingNode(): {
    root: Node;
    comp: LoadingLayer;
    progressBar: ProgressBar;
    progressLabel: Label;
} {
    const root = new Node('LoadingLayer');
    for (const name of ['img_fkszw', ...OTHER_LOGOS]) {
        root.addChild(new Node(name));
    }
    const barNode = new Node('ProgressBar');
    barNode.addComponent(ProgressBar);
    root.addChild(barNode);
    const labelNode = new Node('Label');
    labelNode.addComponent(Label).string = '';
    root.addChild(labelNode);
    const comp = root.addComponent(LoadingLayer) as LoadingLayer;
    return {
        root,
        comp,
        progressBar: barNode.getComponent(ProgressBar)!,
        progressLabel: labelNode.getComponent(Label)!,
    };
}

test('bootstrapGame 失败时显示加载失败文案并输出错误，不打开 HomeLayer', async () => {
    installDefaultBundleLoader({ configError: '模拟配置加载失败' });
    const errors: string[] = [];
    const originalError = console.error;
    console.error = (...args: any[]) => errors.push(args.join(' '));

    const lm = LayerManager.instance;
    const opened: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    lm.open = (async (id: UIID) => {
        opened.push(id);
        return null;
    }) as any;
    try {
        const { comp, progressLabel } = createLoadingNode();
        await comp.onAdded();
        assert.equal(progressLabel.string, '加载失败，请重试');
        assert.ok(errors.some((line) => line.includes('[LoadingLayer] bootstrap failed')));
        assert.equal(opened.includes(UIID.HomeLayer), false);
    } finally {
        lm.open = originalOpen;
        console.error = originalError;
    }
});

test('onAdded 隐藏其它马甲 Logo、进度推进到 1，并延时关闭自身打开 HomeLayer', async () => {
    installDefaultBundleLoader();
    const lm = LayerManager.instance;
    const opened: UIID[] = [];
    const closed: UIID[] = [];
    const originalOpen = lm.open.bind(lm);
    const originalClose = lm.close.bind(lm);
    lm.open = (async (id: UIID) => {
        opened.push(id);
        return null;
    }) as any;
    lm.close = ((id: UIID) => {
        closed.push(id);
    }) as any;
    try {
        const { root, comp, progressBar } = createLoadingNode();
        await comp.onAdded();

        assert.equal(root.getChildByName('img_fkszw')!.active, true);
        for (const name of OTHER_LOGOS) {
            assert.equal(root.getChildByName(name)!.active, false, `${name} 应隐藏`);
        }
        assert.equal(progressBar.progress, 1);

        await new Promise((resolve) => setTimeout(resolve, 240));
        assert.deepEqual(closed, [UIID.LoadingLayer]);
        assert.deepEqual(opened, [UIID.HomeLayer]);
    } finally {
        lm.open = originalOpen;
        lm.close = originalClose;
    }
});
