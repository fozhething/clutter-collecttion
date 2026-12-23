// Cocos Creator 运行时替身：实现 assets/scripts 各脚本与测试用到的 cc API，
// 便于在 Node 中验证资源加载、节点摆放、点击回调与界面文本。

export class Color {
    constructor(r = 0, g = 0, b = 0, a = 255) {
        this.r = r;
        this.g = g;
        this.b = b;
        this.a = a;
    }
}

const activeTimers = new Set();

function getNodeWorldTransform(node) {
    let scaleX = 1;
    let scaleY = 1;
    let x = 0;
    let y = 0;
    const chain = [];
    let current = node;
    while (current) {
        chain.unshift(current);
        current = current.parent;
    }
    for (const n of chain) {
        const pos = n._worldPosition ? { x: n._worldPosition.x, y: n._worldPosition.y } : n.position;
        x += (pos.x || 0) * scaleX;
        y += (pos.y || 0) * scaleY;
        scaleX *= n.scale.x;
        scaleY *= n.scale.y;
    }
    return { x, y, scaleX, scaleY };
}

export class Component {
    constructor() {
        this.node = null;
        this._destroyed = false;
        this._timerRecords = [];
        this._scheduleRecords = [];
    }
    get isValid() {
        return !this._destroyed;
    }
    destroy() {
        this._destroyed = true;
        this.unscheduleAllCallbacks();
        return true;
    }
    scheduleOnce(callback, delay = 0) {
        const ms = Math.max(0, Number(delay) || 0) * 1000;
        const record = { id: null, callback };
        record.id = setTimeout(() => {
            activeTimers.delete(record.id);
            const index = this._timerRecords.indexOf(record);
            if (index >= 0) this._timerRecords.splice(index, 1);
            callback();
        }, ms);
        activeTimers.add(record.id);
        this._timerRecords.push(record);
        return record.id;
    }
    schedule(callback, interval = 0, repeat = Infinity, delay = 0) {
        const record = { callback, interval, repeat, delay };
        this._scheduleRecords = this._scheduleRecords.filter((item) => item.callback !== callback);
        this._scheduleRecords.push(record);
        return record;
    }
    isScheduled(callback) {
        return this._scheduleRecords.some((record) => record.callback === callback);
    }
    unschedule(callback) {
        this._timerRecords = this._timerRecords.filter((record) => {
            if (record.callback === callback) {
                clearTimeout(record.id);
                activeTimers.delete(record.id);
                return false;
            }
            return true;
        });
        this._scheduleRecords = this._scheduleRecords.filter((record) => record.callback !== callback);
    }
    unscheduleAllCallbacks() {
        for (const record of this._timerRecords) {
            clearTimeout(record.id);
            activeTimers.delete(record.id);
        }
        this._timerRecords = [];
        this._scheduleRecords = [];
    }
    getComponent(ctor) {
        return this.node ? this.node.getComponent(ctor) : null;
    }
    getComponents(ctor) {
        return this.node ? this.node.getComponents(ctor) : [];
    }
    getComponentInChildren(ctor) {
        return this.node ? this.node.getComponentInChildren(ctor) : null;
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
    setAnchorPoint(x, y) {
        if (typeof x === 'object' && x !== null) {
            this.anchorPoint = { x: x.x, y: x.y };
        } else {
            this.anchorPoint = { x, y };
        }
    }
    convertToNodeSpaceAR(worldPos) {
        const tf = this.node ? getNodeWorldTransform(this.node) : { x: 0, y: 0, scaleX: 1, scaleY: 1 };
        const sx = tf.scaleX || 1;
        const sy = tf.scaleY || 1;
        return new Vec3(
            ((worldPos.x || 0) - tf.x) / sx,
            ((worldPos.y || 0) - tf.y) / sy,
            0
        );
    }
    getBoundingBoxToWorld() {
        const tf = this.node ? getNodeWorldTransform(this.node) : { x: 0, y: 0, scaleX: 1, scaleY: 1 };
        const width = (this.contentSize.width || 0) * tf.scaleX;
        const height = (this.contentSize.height || 0) * tf.scaleY;
        const minX = tf.x - width * (this.anchorPoint.x ?? 0.5);
        const minY = tf.y - height * (this.anchorPoint.y ?? 0.5);
        return new Rect(minX, minY, width, height);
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

export class Sprite extends Component {
    constructor() {
        super();
        this.spriteFrame = null;
        this.color = null;
        this.sizeMode = 0;
        this.type = 0;
        this.fillRange = 1;
    }
}
Sprite.Type = { SIMPLE: 0, SLICED: 1, TILED: 2, FILLED: 3 };
Sprite.SizeMode = { CUSTOM: 0, TRIMMED: 1, RAW: 2 };

export class AudioClip {
    constructor(name = '') {
        this.name = name;
    }
}

export class AudioSource extends Component {
    constructor() {
        super();
        this.clip = null;
        this.volume = 1;
        this.playing = false;
        this.loop = false;
        this.playOnAwake = true;
        this.oneShotCalls = [];
    }
    play() {
        this.playing = true;
    }
    stop() {
        this.playing = false;
    }
    playOneShot(clip, volume = 1) {
        this.oneShotCalls.push({ clip, volume });
    }
}

export class BlockInputEvents extends Component {}

export class PolygonCollider2D extends Component {
    constructor() {
        super();
        this.points = [];
        this.editing = false;
    }
}

export class EditBox extends Component {
    constructor() {
        super();
        this.string = '';
        this.placeholder = '';
    }
}

export class Slider extends Component {
    constructor() {
        super();
        this.progress = 0;
    }
}

export class ScrollView extends Component {
    constructor() {
        super();
        this.vertical = false;
        this.horizontal = false;
        this.inertia = true;
        this.elastic = true;
        this.content = null;
    }
}

export class ProgressBar extends Component {
    constructor() {
        super();
        this.progress = 0;
    }
}

export class UIOpacity extends Component {
    constructor() {
        super();
        this.opacity = 255;
    }
}

export class Widget extends Component {
    constructor() {
        super();
        this.isAlignTop = false;
        this.isAlignBottom = false;
        this.isAlignLeft = false;
        this.isAlignRight = false;
        this.isAlignHorizontalCenter = false;
        this.isAlignVerticalCenter = false;
        this.top = 0;
        this.bottom = 0;
        this.left = 0;
        this.right = 0;
        this.alignMode = 0;
    }
}
Widget.AlignMode = { ONCE: 0, ON_WINDOW_RESIZE: 1, ALWAYS: 2 };

export class Mask extends Component {
    constructor() {
        super();
        this.enabled = true;
    }
}

export class Layout extends Component {
    constructor() {
        super();
        this.type = 0;
        this.resizeMode = 0;
        this.startAxis = 0;
        this.paddingLeft = 0;
        this.paddingRight = 0;
        this.paddingTop = 0;
        this.paddingBottom = 0;
        this.spacingX = 0;
        this.spacingY = 0;
    }
}
Layout.Type = { NONE: 0, HORIZONTAL: 1, VERTICAL: 2, GRID: 3 };
Layout.AxisDirection = { HORIZONTAL: 0, VERTICAL: 1 };
Layout.ResizeMode = { NONE: 0, CONTAINER: 1, CHILDREN: 2 };

export class Vec2 {
    constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
    }
    clone() {
        return new Vec2(this.x, this.y);
    }
    static distance(a, b) {
        const dx = (a?.x || 0) - (b?.x || 0);
        const dy = (a?.y || 0) - (b?.y || 0);
        return Math.sqrt(dx * dx + dy * dy);
    }
}

export class Rect {
    constructor(x = 0, y = 0, width = 0, height = 0) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
    }
    get xMin() {
        return this.x;
    }
    get xMax() {
        return this.x + this.width;
    }
    get yMin() {
        return this.y;
    }
    get yMax() {
        return this.y + this.height;
    }
}

export class Vec3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
    }
    clone() {
        return new Vec3(this.x, this.y, this.z);
    }
}

function applyTweenProps(target, props) {
    if (!props) return;
    for (const key of Object.keys(props)) {
        const value = props[key];
        if (value && typeof value === 'object' && 'x' in value && 'y' in value) {
            target[key] = new Vec3(value.x, value.y, value.z ?? 0);
        } else {
            target[key] = value;
        }
    }
}

class TweenMock {
    constructor(target) {
        this.target = target;
        this.steps = [];
    }
    to(_duration, props, options) {
        this.steps.push(() => {
            if (props) {
                const keys = Object.keys(props);
                const canInterpolate =
                    options &&
                    typeof options.onUpdate === 'function' &&
                    keys.length > 0 &&
                    keys.every((key) => typeof props[key] === 'number' && typeof this.target[key] === 'number');
                if (canInterpolate) {
                    const starts = {};
                    for (const key of keys) starts[key] = this.target[key];
                    for (const key of keys) this.target[key] = starts[key] + (props[key] - starts[key]) * 0.5;
                    options.onUpdate();
                    for (const key of keys) this.target[key] = props[key];
                    options.onUpdate();
                } else {
                    applyTweenProps(this.target, props);
                    if (options && typeof options.onUpdate === 'function') {
                        options.onUpdate();
                    }
                }
            } else if (options && typeof options.onUpdate === 'function') {
                options.onUpdate();
            }
        });
        return this;
    }
    by(_duration, props) {
        this.steps.push(() => {
            if (!props) return;
            for (const key of Object.keys(props)) {
                const delta = props[key];
                if (delta && typeof delta === 'object' && 'x' in delta && 'y' in delta) {
                    const cur = this.target[key];
                    if (cur && typeof cur === 'object') {
                        this.target[key] = new Vec3((cur.x || 0) + (delta.x || 0), (cur.y || 0) + (delta.y || 0), (cur.z || 0) + (delta.z || 0));
                    } else {
                        this.target[key] = new Vec3(delta.x, delta.y, delta.z ?? 0);
                    }
                } else if (typeof delta === 'number' && typeof this.target[key] === 'number') {
                    this.target[key] += delta;
                } else {
                    this.target[key] = delta;
                }
            }
        });
        return this;
    }
    call(callback) {
        this.steps.push(() => callback());
        return this;
    }
    delay(_duration) {
        this.steps.push(() => {});
        return this;
    }
    start() {
        for (const step of this.steps) {
            step();
        }
        return this;
    }
    stop() {
        return this;
    }
}

export function tween(target) {
    return new TweenMock(target);
}

export class SpriteFrame {
    constructor(sizeOrWidth = {}, height) {
        let width = 0;
        let h = 0;
        if (typeof sizeOrWidth === 'number') {
            width = sizeOrWidth;
            h = typeof height === 'number' ? height : sizeOrWidth;
        } else if (sizeOrWidth && typeof sizeOrWidth === 'object') {
            width = sizeOrWidth.width ?? 0;
            h = sizeOrWidth.height ?? 0;
        }
        this.originalSize = { width, height: h };
        this.rect = { x: 0, y: 0, width, height: h };
    }
}

export class EventTouch {
    constructor(optionsOrX = 0, y = 0) {
        this.type = 'touch-end';
        if (optionsOrX && typeof optionsOrX === 'object') {
            const opts = optionsOrX;
            this.touches = opts.touches || [];
            const loc = opts.location || (this.touches[0] ? this.touches[0].getUILocation() : { x: 0, y: 0 });
            this._location = { x: loc.x, y: loc.y };
            const delta = opts.delta || (this.touches[0] && this.touches[0].getUIDelta ? this.touches[0].getUIDelta() : { x: 0, y: 0 });
            this._delta = { x: delta.x || 0, y: delta.y || 0 };
        } else {
            this.touches = [];
            this._location = { x: optionsOrX, y };
            this._delta = { x: 0, y: 0 };
        }
    }
    getTouches() {
        return this.touches;
    }
    getUILocation() {
        return new Vec2(this._location.x, this._location.y);
    }
    getUIDelta() {
        return new Vec2(this._delta.x, this._delta.y);
    }
}

export class EventMouse {
    constructor(scrollY = 0) {
        this._scrollY = typeof scrollY === 'object' && scrollY !== null ? (scrollY.scrollY ?? 0) : scrollY;
    }
    getScrollY() {
        return this._scrollY;
    }
}

export class AssetManager {
    constructor() {
        this.bundles = {};
    }
}

export class Node {
    constructor(name = '') {
        this.name = name;
        this.children = [];
        this.parent = null;
        this.components = [];
        this.layer = 0;
        this.position = { x: 0, y: 0, z: 0 };
        this.scale = new Vec3(1, 1, 1);
        this._worldPosition = null;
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
    get activeInHierarchy() {
        let current = this;
        while (current) {
            if (!current.active || current._destroyed) return false;
            current = current.parent;
        }
        return true;
    }
    addChild(child) {
        if (child.parent) {
            child.parent.removeChild(child);
        }
        child.parent = this;
        this.children.push(child);
    }
    setParent(parent) {
        if (this.parent === parent) return;
        if (this.parent) {
            this.parent.removeChild(this);
        }
        this.parent = parent;
        if (parent && !parent.children.includes(this)) {
            parent.children.push(this);
        }
    }
    insertChild(a, b) {
        let child = a;
        let index = b;
        if (typeof a === 'number') {
            index = a;
            child = b;
        }
        if (child.parent) {
            child.parent.removeChild(child);
        }
        child.parent = this;
        const target = Math.max(0, Math.min(Number(index) || 0, this.children.length));
        this.children.splice(target, 0, child);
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
    getChildByPath(path) {
        const parts = String(path)
            .split('/')
            .filter((segment) => segment.length > 0);
        let current = this;
        for (const part of parts) {
            current = current.getChildByName(part);
            if (!current) return null;
        }
        return current;
    }
    setPosition(x, y = 0, z = 0) {
        if (x && typeof x === 'object') {
            this.position = { x: x.x, y: x.y, z: x.z ?? 0 };
        } else {
            this.position = { x, y, z };
        }
        this._worldPosition = null;
    }
    getPosition() {
        return { ...this.position };
    }
    getWorldPosition() {
        if (this._worldPosition) {
            return new Vec3(this._worldPosition.x, this._worldPosition.y, this._worldPosition.z);
        }
        const tf = getNodeWorldTransform(this);
        return new Vec3(tf.x, tf.y, 0);
    }
    getWorldScale() {
        const tf = getNodeWorldTransform(this);
        return new Vec3(tf.scaleX, tf.scaleY, 1);
    }
    setWorldPosition(x, y = 0, z = 0) {
        if (x && typeof x === 'object') {
            this._worldPosition = new Vec3(x.x, x.y, x.z ?? 0);
        } else {
            this._worldPosition = new Vec3(x, y, z);
        }
        this.position = { x: this._worldPosition.x, y: this._worldPosition.y, z: this._worldPosition.z };
    }
    setScale(x, y = 1, z = 1) {
        if (x && typeof x === 'object') {
            this.scale = new Vec3(x.x, x.y, x.z ?? 1);
        } else {
            this.scale = new Vec3(x, y, z);
        }
    }
    getScale() {
        return { x: this.scale.x, y: this.scale.y, z: this.scale.z };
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
        if (typeof component.onLoad === 'function' && !component._onLoadCalled) {
            component._onLoadCalled = true;
            component.onLoad();
        }
        return component;
    }
    getComponent(ctor) {
        return this.components.find((component) => component instanceof ctor) ?? null;
    }
    getComponents(ctor) {
        return this.components.filter((component) => component instanceof ctor);
    }
    getComponentInChildren(ctor) {
        for (const child of this.children) {
            const found = child.getComponent(ctor);
            if (found) return found;
            const nested = child.getComponentInChildren(ctor);
            if (nested) return nested;
        }
        return null;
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
        for (const component of this.components) {
            component._destroyed = true;
            if (typeof component.unscheduleAllCallbacks === 'function') component.unscheduleAllCallbacks();
        }
        for (const child of [...this.children]) {
            child.destroy();
        }
        if (this.parent) {
            this.parent.removeChild(this);
        }
        return true;
    }
}

Node.EventType = {
    TOUCH_START: 'touch-start',
    TOUCH_MOVE: 'touch-move',
    TOUCH_END: 'touch-end',
    TOUCH_CANCEL: 'touch-cancel',
    MOUSE_WHEEL: 'mouse-wheel',
};

export class Prefab {
    constructor(name = 'Prefab', options = {}) {
        this.name = name;
        this.rootSize = options.rootSize || { width: 0, height: 0 };
        this.childSize = options.childSize || { width: 200, height: 150 };
        this.componentFactories = options.componentFactories || [];
        this.build = typeof options.build === 'function' ? options.build : null;
    }
}

export class JsonAsset {
    constructor(json = null) {
        this.json = json;
    }
}

function cloneNode(source) {
    const node = new Node(source.name);
    node.layer = source.layer;
    node.position = { ...source.position };
    node.scale = new Vec3(source.scale.x, source.scale.y, source.scale.z);
    node._worldPosition = source._worldPosition
        ? new Vec3(source._worldPosition.x, source._worldPosition.y, source._worldPosition.z)
        : null;
    node._angle = source._angle;
    node.active = source.active;
    for (const component of source.components) {
        const copied = new component.constructor();
        for (const key of Object.keys(component)) {
            if (key === 'node' || key === 'target' || key === '_destroyed' || key === '_timerRecords') continue;
            const value = component[key];
            if (value && typeof value === 'object' && !(value instanceof Component)) {
                try {
                    copied[key] = JSON.parse(JSON.stringify(value));
                } catch {
                    copied[key] = value;
                }
            } else {
                copied[key] = value;
            }
        }
        copied.node = node;
        copied._destroyed = false;
        copied._timerRecords = [];
        copied._scheduleRecords = [];
        node.components.push(copied);
    }
    for (const child of source.children) {
        node.addChild(cloneNode(child));
    }
    return node;
}

export function instantiate(prefab) {
    if (prefab && typeof prefab.build === 'function') {
        return prefab.build();
    }
    if (prefab instanceof Node) {
        return cloneNode(prefab);
    }
    const root = new Node(prefab && prefab.name ? prefab.name : 'Instance');
    const rootTransform = root.addComponent(UITransform);
    const childSize = (prefab && prefab.childSize) || { width: 200, height: 150 };
    const rootSize = (prefab && prefab.rootSize) || { width: childSize.width, height: childSize.height };
    rootTransform.setContentSize(rootSize.width || childSize.width, rootSize.height || childSize.height);

    const img = new Node('img');
    const imgTransform = img.addComponent(UITransform);
    imgTransform.setContentSize(childSize.width, childSize.height);
    img.addComponent(Sprite);
    root.addChild(img);

    const factories = (prefab && prefab.componentFactories) || [];
    for (const factory of factories) {
        root.addComponent(factory);
    }
    return root;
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
    _listeners: [],
    setDesignResolutionSize(width, height, policy) {
        this.designResolution = { width, height, policy };
    },
    on(event, callback, target) {
        if (event !== 'canvas-resize') return;
        const exists = this._listeners.some((item) => item.callback === callback && item.target === target);
        if (!exists) this._listeners.push({ callback, target });
    },
    off(event, callback, target) {
        if (event !== 'canvas-resize') return;
        this._listeners = this._listeners.filter(
            (item) => !(item.callback === callback && item.target === target)
        );
    },
};

const loaderState = {
    handler: null,
    calls: [],
    bundleHandler: null,
    bundleCalls: [],
    bundleLoadCalls: [],
    bundles: new Map(),
};

class MockBundle {
    constructor(name) {
        this.name = name;
    }
    load(path, type, callback) {
        loaderState.bundleCalls.push({ bundle: this.name, path, type });
        if (!loaderState.bundleHandler) {
            queueMicrotask(() => callback(new Error(`mock bundle ${this.name} 未配置处理器：${path}`), null));
            return;
        }
        loaderState.bundleHandler(this.name, path, type, callback);
    }
    release() {}
}

export const assetManager = {
    getBundle(name) {
        return loaderState.bundles.get(name) || null;
    },
    loadBundle(name, optionsOrCallback, maybeCallback) {
        const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback;
        loaderState.bundleLoadCalls.push(name);
        let bundle = loaderState.bundles.get(name);
        if (!bundle) {
            bundle = new MockBundle(name);
            loaderState.bundles.set(name, bundle);
        }
        queueMicrotask(() => callback && callback(null, bundle));
    },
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

const storageMap = new Map();

export const sys = {
    localStorage: {
        getItem(key) {
            return storageMap.has(key) ? storageMap.get(key) : null;
        },
        setItem(key, value) {
            storageMap.set(key, String(value));
        },
        removeItem(key) {
            storageMap.delete(key);
        },
        clear() {
            storageMap.clear();
        },
    },
};

// 供测试通过 globalThis.__CC_MOCK__ 控制替身状态
export const __mock = {
    state: loaderState,
    screen,
    view,
    sys,
    storageMap,
    setLoadHandler(handler) {
        loaderState.handler = handler;
    },
    setBundleHandler(handler) {
        loaderState.bundleHandler = handler;
    },
    resetStorage() {
        storageMap.clear();
    },
    clearStorage() {
        storageMap.clear();
    },
    reset() {
        loaderState.handler = null;
        loaderState.calls.length = 0;
        loaderState.bundleHandler = null;
        loaderState.bundleCalls.length = 0;
        loaderState.bundleLoadCalls.length = 0;
        loaderState.bundles.clear();
        view.designResolution = null;
        view._listeners = [];
        screen.windowSize = { width: 720, height: 1560 };
        storageMap.clear();
        for (const id of Array.from(activeTimers)) {
            clearTimeout(id);
        }
        activeTimers.clear();
    },
};

globalThis.__CC_MOCK__ = __mock;
