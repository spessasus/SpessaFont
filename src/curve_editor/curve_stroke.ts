import {
    CURVE_RANGE,
    type CurvePoint,
    getCurveY,
    MAX_CURVE_POINTS
} from "./curve_points.ts";
import { getDistance, simplifyPoints } from "./curve_simplify.ts";

/**
 * How much of a hand's shaking is left out, 0.6% of the graph.
 */
const STROKE_TOLERANCE = 100;
/**
 * The curve reaches a drawn line within this much input (one MIDI value).
 */
const JOIN_WIDTH = 128;
/**
 * A join that changes the output by less is not needed. It is more than a pixel of the graph, so
 * a line drawn from the curve itself has none.
 */
const JOIN_TOLERANCE = 40;

/**
 * A line drawn by hand. It has one output for each input, so drawing back over it replaces what
 * was there.
 */
export interface CurveStroke {
    /**
     * Ordered by x.
     */
    readonly points: readonly CurvePoint[];
    /**
     * Where the pointer was last.
     */
    readonly end: CurvePoint;
}

export function startStroke(point: CurvePoint) {
    return { points: [point], end: point };
}

export function extendStroke({ points, end }: CurveStroke, to: CurvePoint) {
    const [left, right] = to.x >= end.x ? [end, to] : [to, end];
    return {
        points: [
            ...points.filter((p) => p.x < left.x),
            // Straight up or down, only the new place counts
            ...(left.x === right.x ? [to] : [left, right]),
            ...points.filter((p) => p.x > right.x)
        ],
        end: to
    };
}

/**
 * Replaces the part of the curve under the line, and keeps the rest as it is.
 */
export function applyStroke(
    points: readonly CurvePoint[],
    stroke: CurveStroke
) {
    // A hand shakes sideways too, which is a large change of the output on a steep line
    const drawn = simplifyPoints(stroke.points, STROKE_TOLERANCE, getDistance);
    const last = drawn.length - 1;
    const left = drawn[0].x - JOIN_WIDTH;
    const right = drawn[last].x + JOIN_WIDTH;
    // With the whole step, if there is one at the left place. The last point of a step at the
    // right place is the join
    const before = points.filter((p) => p.x <= left);
    const after = points.filter((p) => p.x > right);
    const addJoin = (x: number, neighbor: CurvePoint, end: CurvePoint) => {
        const join = { x, y: Math.round(getCurveY(points, x)) };
        // Drawn from a place on the curve, the line goes on without it
        return simplifyPoints([neighbor, join, end], JOIN_TOLERANCE).length > 2
            ? [join]
            : [];
    };
    const leftNeighbor = before.at(-1);
    const rightNeighbor = after.at(0);
    // A line that comes this close to an end of the input goes all the way
    if (!leftNeighbor) {
        drawn[0] = { x: 0, y: drawn[0].y };
    }
    if (!rightNeighbor) {
        drawn[last] = { x: CURVE_RANGE, y: drawn[last].y };
    }
    const replaced = [
        ...before,
        ...(leftNeighbor ? addJoin(left, leftNeighbor, drawn[0]) : []),
        ...drawn,
        ...(rightNeighbor ? addJoin(right, rightNeighbor, drawn[last]) : []),
        ...after
    ];
    // A curve that would not fit in a file stays as it is
    return replaced.length > MAX_CURVE_POINTS ? points : replaced;
}
