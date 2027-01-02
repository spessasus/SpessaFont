import type { CurvePoint } from "./curve_points.ts";

/**
 * The points a shape does not need within this tolerance (0.15% of the graph) are left out, so it
 * stays easy to edit by hand.
 */
export const SHAPE_TOLERANCE = 25;

/**
 * How much the curve's output changes at the point with a line between two others instead.
 */
function getOutputChange(p: CurvePoint, a: CurvePoint, b: CurvePoint) {
    // Only the first and the last point of a step matter
    return a.x === b.x
        ? 0
        : Math.abs(p.y - a.y - ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x));
}

/**
 * How far the point is from the line between two others. On a steep line, a short distance can
 * still be a large change of the output.
 */
export function getDistance(p: CurvePoint, a: CurvePoint, b: CurvePoint) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const along =
        lengthSquared === 0
            ? 0
            : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared;
    const t = Math.max(0, Math.min(1, along));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Leaves out the points that are within the tolerance of the line without them
 * (Ramer–Douglas–Peucker). The first and the last point stay.
 * @param points the points
 * @param tolerance the largest change
 * @param getChange how much changes without a point, the output by default
 */
export function simplifyPoints(
    points: readonly CurvePoint[],
    tolerance: number,
    getChange = getOutputChange
) {
    const kept = new Set([0, points.length - 1]);
    // A list of the spans left instead of recursion, as a curve can have thousands of points
    const spans = [[0, points.length - 1]];
    for (let span = spans.pop(); span; span = spans.pop()) {
        const [first, last] = span;
        let farthest = first;
        let change = tolerance;
        for (let i = first + 1; i < last; i++) {
            const c = getChange(points[i], points[first], points[last]);
            if (c <= change) {
                continue;
            }
            change = c;
            farthest = i;
        }
        if (farthest === first) {
            continue;
        }
        kept.add(farthest);
        spans.push([first, farthest], [farthest, last]);
    }
    return points.filter((_, i) => kept.has(i));
}
