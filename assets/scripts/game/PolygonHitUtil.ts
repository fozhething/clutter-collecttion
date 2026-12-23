import { UITransform, Vec2, Vec3 } from 'cc';

/**
 * 多边形/像素级碰撞点击检测工具（1:1 对应原工程 PolygonHitUtil）
 */
export class PolygonHitUtil {
    /**
     * 射线法判断点是否在多边形内
     */
    public static isPointInPolygon(point: Vec2, polygon: Vec2[]): boolean {
        if (polygon.length < 3) return false;
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x;
            const yi = polygon[i].y;
            const xj = polygon[j].x;
            const yj = polygon[j].y;

            const intersect =
                yi > point.y !== yj > point.y &&
                point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-7) + xi;
            if (intersect) inside = !inside;
        }
        return inside;
    }

    /**
     * 判断屏幕/世界坐标点是否命中带 UITransform（及可选多边形顶点）的节点
     */
    public static hitTestNode(
        worldPos: Vec3,
        uiTransform: UITransform,
        localPolygon?: Vec2[]
    ): boolean {
        const localPos = uiTransform.convertToNodeSpaceAR(worldPos);
        if (localPolygon && localPolygon.length >= 3) {
            return this.isPointInPolygon(new Vec2(localPos.x, localPos.y), localPolygon);
        }
        const size = uiTransform.contentSize;
        const anchor = uiTransform.anchorPoint;
        const minX = -size.width * anchor.x;
        const maxX = size.width * (1 - anchor.x);
        const minY = -size.height * anchor.y;
        const maxY = size.height * (1 - anchor.y);
        return localPos.x >= minX && localPos.x <= maxX && localPos.y >= minY && localPos.y <= maxY;
    }
}
