// Cocos Creator 运行时替身：只实现 assets/scripts 四个脚本用到的 cc API，便于在 Node 中做单元测试。
// 行为尽量贴近引擎：组件挂载、节点子节点顺序、destroy、Button 点击事件、resources.load 回调等。

export class Color {
    constructor(r = 0, g = 0, b = 0, a = 255) {
        this.r = r;
        this.g = g;
        this.b = b;
        this.a = a;
    }
}

export class Component {
    constructor() {
        this.node = null;
        this._destroyed = false;
    }
    get isValid() {
        return !this._destroyed;
    }
    destroy() {
        this._destroyed = true;
        return true;
    }
}

export class UITransform extends Component {
    constructor() {
        super();
        this.contentSize = { width: 0, height: 0 };
        this.anchorPoint = { x: 0.5, y: 0.5 };
    }
    setContentSize(width, height) {
        if (typeof width === 'object' && width !== null) {
            this.contentSize = { width: width.width, height: width.height };
        } else {
            this.contentSize = { width, height };
        }
    }
}

export class Graphics extends Component {
    constructor() {
        super();
        this.fillColor = null;
        this.strokeColor = null;
        this.lineWidth = 1;
        this.commands = [];
    }
    rect(x, y, width, height) {
        this.commands.push({ op: 'rect', x, y, width, height, fillColor: this.fillColor });
    }
    roundRect(x, y, width, height, radius) {
        this.commands.push({
            op: 'roundRect',
            x,
            y,
            width,
            height,
            radius,
            fillColor: this.fillColor,
            strokeColor: this.strokeColor,
            lineWidth: this.lineWidth,
        });
    }
    fill() {
        this.commands.push({ op: 'fill', color: this.fillColor });
    }
    stroke() {
        this.commands.push({ op: 'stroke', color: this.strokeColor, lineWidth: this.lineWidth });
    }
    clear() {
        this.commands.length = 0;
    }
}

export class Label extends Component {
    constructor() {
        super();
        this.string = '';
        this.fontSize = 40;
        this.lineHeight = 40;
        this.color = null;
        this.horizontalAlign = 0;
        this.verticalAlign = 0;
    }
}
Label.HorizontalAlign = { LEFT: 0, CENTER: 1, RIGHT: 2 };
Label.VerticalAlign = { TOP: 0, CENTER: 1, BOTTOM: 2 };

export class Button extends Component {
    constructor() {
        super();
        this.transition = 0;
        this.zoomScale = 1;
        this.target = null;
        this.interactable = true;
    }
}
Button.EventType = { CLICK: 'click' };
Button.Transition = { NONE: 0, COLOR: 1, SPRITE: 2, SCALE: 3 };

export class Node {
    constructor(name = '') {
        this.name = name;
        this.children = [];
        this.parent = null;
        this.components = [];
        this.layer = 0;
        this.position = { x: 0, y: 0, z: 0 };
        this.scale = { x: 1, y: 1, z: 1 };
        this._angle = 0;
        this.active = true;
        this._destroyed = false;
        this._listeners = new Map();
    }
    get angle() {
        return this._angle;
    }
    set angle(value) {
        this._angle = value;
    }
    get isValid() {
        return !this._destroyed;
    }
    addChild(child) {
        if (child.parent) {
            child.parent.removeChild(child);
        }
        child.parent = this;
        this.children.push(child);
    }
    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index >= 0) {
            this.children.splice(index, 1);
        }
        if (child.parent === this) {
            child.parent = null;
        }
    }
    removeAllChildren() {
        for (const child of this.children) {
            child.parent = null;
        }
        this.children.length = 0;
    }
    getChildByName(name) {
        return this.children.find((child) => child.name === name) ?? null;
    }
    setPosition(x, y, z = 0) {
        this.position = { x, y, z };
    }
    getPosition() {
        return { ...this.position };
    }
    setScale(x, y = 1, z = 1) {
        this.scale = { x, y, z };
    }
    getScale() {
        return { ...this.scale };
    }
    setSiblingIndex(index) {
        if (!this.parent) return;
        const siblings = this.parent.children;
        const current = siblings.indexOf(this);
        if (current < 0) return;
        siblings.splice(current, 1);
        const target = Math.max(0, Math.min(index, siblings.length));
        siblings.splice(target, 0, this);
    }
    getSiblingIndex() {
        return this.parent ? this.parent.children.indexOf(this) : 0;
    }
    addComponent(ctor) {
        const component = new ctor();
        component.node = this;
        this.components.push(component);
        return component;
    }
    getComponent(ctor) {
        return this.components.find((component) => component instanceof ctor) ?? null;
    }
    getComponents(ctor) {
        return this.components.filter((component) => component instanceof ctor);
    }
    on(event, callback, target) {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, []);
        }
        this._listeners.get(event).push({ callback, target });
    }
    off(event, callback, target) {
        const list = this._listeners.get(event);
        if (!list) return;
        this._listeners.set(
            event,
            list.filter((item) => !(item.callback === callback && item.target === target))
        );
    }
    emit(event, ...args) {
        const list = this._listeners.get(event) || [];
        for (const item of [...list]) {
            item.callback.apply(item.target, args);
        }
    }
    destroy() {
        this._destroyed = true;
        for (const child of [...this.children]) {
            child.destroy();
        }
        if (this.parent) {
            this.parent.removeChild(this);
        }
        return true;
    }
}

Node.EventType = { TOUCH_START: 'touch-start', TOUCH_END: 'touch-end', TOUCH_CANCEL: 'touch-cancel' };

export class Prefab {
    constructor(name = 'Prefab') {
        this.name = name;
    }
}

export class JsonAsset {
    constructor(json = null) {
        this.json = json;
    }
}

export function instantiate(prefab) {
    const node = new Node(prefab && prefab.name ? prefab.name : 'Instance');
    // 与 assets/resources/prefab/Item.prefab 保持一致：根节点带一个 150x150 的 UITransform
    const transform = node.addComponent(UITransform);
    transform.setContentSize(150, 150);
    return node;
}

export const Layers = {
    Enum: {
        NONE: 0,
        UI_3D: 1048576,
        UI_2D: 33554432,
        DEFAULT: 1073741824,
    },
};

export const ResolutionPolicy = {
    EXACT_FIT: 0,
    NO_BORDER: 1,
    SHOW_ALL: 2,
    FIXED_HEIGHT: 3,
    FIXED_WIDTH: 4,
};

export const screen = {
    windowSize: { width: 720, height: 1560 },
};

export const view = {
    designResolution: null,
    setDesignResolutionSize(width, height, policy) {
        this.designResolution = { width, height, policy };
    },
};

const loaderState = {
    handler: null,
    calls: [],
};

export const resources = {
    load(path, type, callback) {
        loaderState.calls.push({ path, type });
        if (!loaderState.handler) {
            callback(new Error(`mock resources.load 未配置处理器：${path}`), null);
            return;
        }
        loaderState.handler(path, type, callback);
    },
    release() {},
};

export const _decorator = {
    ccclass: () => (target) => target,
    property: () => () => {},
};

// 供测试通过 globalThis.__CC_MOCK__ 控制替身状态（避免测试文件直接依赖 mock 路径）
export const __mock = {
    state: loaderState,
    screen,
    view,
    setLoadHandler(handler) {
        loaderState.handler = handler;
    },
    reset() {
        loaderState.handler = null;
        loaderState.calls.length = 0;
        view.designResolution = null;
        screen.windowSize = { width: 720, height: 1560 };
    },
};

globalThis.__CC_MOCK__ = __mock;
