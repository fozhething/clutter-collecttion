import { Node, tween, Vec3 } from 'cc';

/**
 * 抛物线飞行动画工具（1:1 对应原工程 ProjectileUtil）
 */
export class ProjectileUtil {
    public static flyBezier(
        node: Node,
        startWorldPos: Vec3,
        endWorldPos: Vec3,
        duration = 0.35,
        arcHeight = 140,
        targetScale = 0.45,
        onComplete?: () => void
    ): void {
        node.setWorldPosition(startWorldPos);
        const midWorld = new Vec3(
            (startWorldPos.x + endWorldPos.x) * 0.5,
            Math.max(startWorldPos.y, endWorldPos.y) + arcHeight,
            0
        );
        const state = { t: 0 };
        const startScale = node.scale.clone();

        tween(state)
            .to(
                duration,
                { t: 1 },
                {
                    easing: 'quadOut',
                    onUpdate: () => {
                        if (!node.isValid) return;
                        const t = state.t;
                        const inv = 1 - t;
                        const x = inv * inv * startWorldPos.x + 2 * inv * t * midWorld.x + t * t * endWorldPos.x;
                        const y = inv * inv * startWorldPos.y + 2 * inv * t * midWorld.y + t * t * endWorldPos.y;
                        node.setWorldPosition(x, y, 0);
                        const s = startScale.x + (targetScale - startScale.x) * t;
                        node.setScale(s, s, 1);
                    },
                }
            )
            .call(() => {
                onComplete?.();
            })
            .start();
    }
}
