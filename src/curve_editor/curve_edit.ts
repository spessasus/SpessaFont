import {
    CURVE_RANGE,
    type CurvePoint,
    MAX_CURVE_POINTS
} from "./curve_points.ts";

/**
 * Points by their index. An edit that adds or removes points gives them new indexes.
 */
export type PointSelection = ReadonlySet<number>;

/**
 * The first and the last point stay at the ends of the input and only move up and down.
 */
export function isEndPoint(points: readonly CurvePoint[], index: number) {
    return index === 0 || index === points.length - 1;
}

/**
 * Adds a point between the ends, after the points with the same x.
 * @returns the new points and the new point's index, or undefined when the curve already has as
 * many points as a file can store
 */
export function addPoint(points: readonly CurvePoint[], point: CurvePoint) {
    // One less than the limit, as a curve that long can have no room for its ends, and a point
    // outside of them would be out of order
    if (points.length >= MAX_CURVE_POINTS - 1) {
        return;
    }
    const next = points.findIndex((p) => p.x > point.x);
    const index = Math.max(1, next === -1 ? points.length - 1 : next);
    return { points: points.toSpliced(index, 0, point), index };
}

/**
 * Moves the points together, as far as the other points and the edges let them.
 */
export function movePoints(
    points: readonly CurvePoint[],
    selection: PointSelection,
    by: CurvePoint
) {
    let left = -CURVE_RANGE;
    let right = CURVE_RANGE;
    let down = -CURVE_RANGE;
    let up = CURVE_RANGE;
    const isMovingSideways = (index: number) =>
        selection.has(index) && !isEndPoint(points, index);
    for (const index of selection) {
        const { x, y } = points[index];
        down = Math.max(down, -y);
        up = Math.min(up, CURVE_RANGE - y);
        if (!isMovingSideways(index)) {
            continue;
        }
        if (!isMovingSideways(index - 1)) {
            left = Math.max(left, points[index - 1].x - x);
        }
        if (!isMovingSideways(index + 1)) {
            right = Math.min(right, points[index + 1].x - x);
        }
    }
    const dx = Math.max(left, Math.min(right, by.x));
    const dy = Math.max(down, Math.min(up, by.y));
    return points.map((p, i) =>
        selection.has(i)
            ? { x: isMovingSideways(i) ? p.x + dx : p.x, y: p.y + dy }
            : p
    );
}

/**
 * Removes the points, except for the first and the last one.
 */
export function deletePoints(
    points: readonly CurvePoint[],
    selection: PointSelection
) {
    return points.filter((_, i) => !selection.has(i) || isEndPoint(points, i));
}

/**
 * The point closest to a place on the graph, if one is near enough.
 * @param points the curve's points
 * @param place the place, in the units of the points
 * @param pixels how many pixels a unit of each axis takes
 * @param radius how far in pixels the point may be
 */
export function findPoint(
    points: readonly CurvePoint[],
    place: CurvePoint,
    pixels: CurvePoint,
    radius: number
) {
    let found: number | undefined;
    let closest = radius;
    for (const [i, { x, y }] of points.entries()) {
        const distance = Math.hypot(
            (x - place.x) * pixels.x,
            (y - place.y) * pixels.y
        );
        // Of two points in the same place, the one that also moves sideways can be dragged away
        const isTaken = distance === closest && found !== undefined;
        if (distance > closest || (isTaken && isEndPoint(points, i))) {
            continue;
        }
        closest = distance;
        found = i;
    }
    return found;
}

/**
 * The points inside the box between two corners.
 */
export function getPointsInBox(
    points: readonly CurvePoint[],
    a: CurvePoint,
    b: CurvePoint
) {
    const selection = new Set<number>();
    for (const [i, { x, y }] of points.entries()) {
        const isInside =
            x >= Math.min(a.x, b.x) &&
            x <= Math.max(a.x, b.x) &&
            y >= Math.min(a.y, b.y) &&
            y <= Math.max(a.y, b.y);
        if (isInside) {
            selection.add(i);
        }
    }
    return selection;
}
