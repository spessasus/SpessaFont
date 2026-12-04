import { type ModulatorCurveType, ModulatorCurveTypes } from "spessasynth_core";
import { getCurveValue } from "../modulator_editing/curve_picker/curve_shape.ts";
import {
    clampToRange,
    concave,
    convex,
    CURVE_CENTER,
    CURVE_RANGE,
    type CurvePoint,
    getCurveY,
    inputToX,
    MAX_CURVE_POINTS
} from "./curve_points.ts";
import { getDistance, simplifyPoints } from "./curve_simplify.ts";

/**
 * The points a tool changes, from the first to the last index.
 */
export interface CurvePart {
    readonly first: number;
    readonly last: number;
}

/**
 * The curve after a tool, and where the part is now, as the tools change the number of points.
 */
export interface ToolResult {
    readonly points: readonly CurvePoint[];
    readonly part: CurvePart;
}

export type CurveShape = "linear" | "concave" | "convex" | "sCurve" | "steps";

const MIDI_XS = Array.from({ length: 128 }, (_, input) => inputToX(input));
/**
 * The points a shape does not need within this tolerance (0.15% of the graph) are left out, so it
 * stays easy to edit by hand.
 */
const SHAPE_TOLERANCE = 25;
/**
 * Smoothing averages about this share of the part around each place.
 */
const SMOOTH_SAMPLES = 256;
const SMOOTH_RADIUS = 12;

const sCurve = (v: number) => (v < 0.5 ? 4 * v ** 3 : 1 - 4 * (1 - v) ** 3);

const SHAPE_FUNCTIONS = {
    linear: (v: number) => v,
    concave,
    convex,
    sCurve
} as const satisfies Record<
    Exclude<CurveShape, "steps">,
    (v: number) => number
>;

/**
 * The fewest points that follow a function from 0 to 1, stretched over an input range. They are
 * at whole MIDI values, as most sources have no others and the numbers stay easy to read.
 */
function samplePoints(
    from: number,
    to: number,
    getY: (position: number) => number
) {
    const xs = [from, ...MIDI_XS.filter((x) => x > from && x < to), to];
    const points = xs.map((x, i) => {
        const position = to === from ? i : (x - from) / (to - from);
        const y = Math.round(getY(position));
        return { x, y: clampToRange(y) };
    });
    return simplifyPoints(points, SHAPE_TOLERANCE);
}

function getPart(points: readonly CurvePoint[], { first, last }: CurvePart) {
    return points.slice(first, last + 1);
}

function replacePart(
    points: readonly CurvePoint[],
    part: CurvePart,
    replacement: readonly CurvePoint[]
) {
    const { first, last } = part;
    const replaced = [
        ...points.slice(0, first),
        ...replacement,
        ...points.slice(last + 1)
    ];
    // A curve that would not fit in a file stays as it is
    return replaced.length > MAX_CURVE_POINTS
        ? { points, part }
        : {
              points: replaced,
              part: { first, last: first + replacement.length - 1 }
          };
}

/**
 * Fills the part with a shape that goes from its first to its last value.
 * @param points the curve
 * @param part the part to fill
 * @param shape the shape
 * @param amount how strongly it bends, from 0 (a straight line) to 1
 * @param stepCount the number of steps, at least 2
 */
export function applyShape(
    points: readonly CurvePoint[],
    part: CurvePart,
    shape: CurveShape,
    amount: number,
    stepCount: number
) {
    const from = points[part.first];
    const to = points[part.last];
    const isWhole = part.first === 0 && part.last === points.length - 1;
    // A whole curve with nowhere to go gets the full range
    const isFlat = isWhole && from.y === to.y;
    const start = isFlat ? 0 : from.y;
    const end = isFlat ? CURVE_RANGE : to.y;
    const width = to.x - from.x;
    // Nothing to fill between the points of a vertical step
    if (width === 0) {
        return { points, part };
    }

    if (shape === "steps") {
        const steps = new Array<CurvePoint>();
        for (let i = 0; i < stepCount; i++) {
            const y = Math.round(start + ((end - start) * i) / (stepCount - 1));
            steps.push(
                { x: Math.round(from.x + (width * i) / stepCount), y },
                { x: Math.round(from.x + (width * (i + 1)) / stepCount), y }
            );
        }
        return replacePart(points, part, steps);
    }

    const bend = SHAPE_FUNCTIONS[shape];
    const low = Math.min(start, end);
    const height = Math.abs(end - start);
    return replacePart(
        points,
        part,
        samplePoints(from.x, to.x, (position) => {
            // A falling curve is mirrored, so concave sags and convex bulges either way
            const v = end >= start ? position : 1 - position;
            return low + height * (v + (bend(v) - v) * amount);
        })
    );
}

/**
 * Reverses the part, so it plays from right to left.
 */
export function reversePart(points: readonly CurvePoint[], part: CurvePart) {
    const ends = points[part.first].x + points[part.last].x;
    return replacePart(
        points,
        part,
        getPart(points, part)
            .toReversed()
            .map(({ x, y }) => ({ x: ends - x, y }))
    );
}

function getOutputRange(points: readonly CurvePoint[]) {
    let low = CURVE_RANGE;
    let high = 0;
    for (const { y } of points) {
        low = Math.min(low, y);
        high = Math.max(high, y);
    }
    return { low, high };
}

/**
 * Turns the part upside down in its own output range.
 */
export function flipPart(points: readonly CurvePoint[], part: CurvePart) {
    const inside = getPart(points, part);
    const { low, high } = getOutputRange(inside);
    return replacePart(
        points,
        part,
        inside.map(({ x, y }) => ({ x, y: low + high - y }))
    );
}

/**
 * Makes the right half of the part a mirror image of the left one. On a whole curve of a bipolar
 * source the right half is turned upside down too, so moving the other way does the opposite.
 */
function mirrorLeftHalf(
    points: readonly CurvePoint[],
    part: CurvePart,
    isBipolar: boolean
) {
    const inside = getPart(points, part);
    const ends = inside[0].x + inside[inside.length - 1].x;
    const middle = Math.floor(ends / 2);
    // Too narrow for a left half
    if (middle === inside[0].x) {
        return { points, part };
    }
    const isTurned = isBipolar && inside.length === points.length;
    const center = {
        x: middle,
        // Before a step in the middle, as the half ends there
        y:
            inside.find((p) => p.x === middle)?.y ??
            Math.round(getCurveY(inside, middle))
    };
    const half = [...inside.filter((p) => p.x < middle), center];
    const copy = half.toReversed().map(({ x, y }) => ({
        x: ends - x,
        y: isTurned ? CURVE_RANGE - y : y
    }));
    return replacePart(points, part, [
        ...half,
        // The halves share their middle point, unless the curve steps there
        ...(copy[0].y === center.y ? copy.slice(1) : copy)
    ]);
}

/**
 * Copies one half of the part onto the other as a mirror image.
 */
export function mirrorPart(
    points: readonly CurvePoint[],
    part: CurvePart,
    keptHalf: "left" | "right",
    isBipolar: boolean
) {
    if (keptHalf === "left") {
        return mirrorLeftHalf(points, part, isBipolar);
    }
    const reversed = reversePart(points, part);
    const mirrored = mirrorLeftHalf(reversed.points, reversed.part, isBipolar);
    return reversePart(mirrored.points, mirrored.part);
}

/**
 * Stretches the part's output so its lowest and highest values become the given ones.
 */
export function fitPart(
    points: readonly CurvePoint[],
    part: CurvePart,
    low: number,
    high: number
) {
    const inside = getPart(points, part);
    const range = getOutputRange(inside);
    const height = range.high - range.low;
    const [lowest, highest] = low < high ? [low, high] : [high, low];
    return replacePart(
        points,
        part,
        inside.map(({ x, y }) => ({
            x,
            y: Math.round(
                // A flat part has no height to stretch, it only moves into the range
                height === 0
                    ? Math.max(lowest, Math.min(y, highest))
                    : low + ((y - range.low) * (high - low)) / height
            )
        }))
    );
}

/**
 * Rounds off the corners of the part. Its first and last value stay.
 */
export function smoothPart(points: readonly CurvePoint[], part: CurvePart) {
    const inside = getPart(points, part);
    const from = inside[0];
    const to = inside[inside.length - 1];
    const count = Math.min(SMOOTH_SAMPLES, to.x - from.x);
    if (count < 2) {
        return { points, part };
    }
    const radius = Math.ceil((SMOOTH_RADIUS * count) / SMOOTH_SAMPLES);
    const getX = (i: number) =>
        Math.round(from.x + ((to.x - from.x) * i) / count);
    const ys = Array.from({ length: count + 1 }, (_, i) =>
        getCurveY(inside, getX(i))
    );
    // A step at an edge of the part stays outside of it
    ys[0] = from.y;
    ys[count] = to.y;
    // The curve goes on the same way past the ends, which keeps their values
    const getY = (i: number) => {
        if (i < 0) {
            return 2 * from.y - ys[-i];
        }
        return i > count ? 2 * to.y - ys[2 * count - i] : ys[i];
    };
    const smoothed = ys.map((_, i) => {
        let sum = 0;
        let weights = 0;
        for (let offset = -radius; offset <= radius; offset++) {
            const weight = radius + 1 - Math.abs(offset);
            sum += getY(i + offset) * weight;
            weights += weight;
        }
        return { x: getX(i), y: clampToRange(Math.round(sum / weights)) };
    });
    // The exact output does not matter here, so a steep slope gets as few points as look the same
    return replacePart(
        points,
        part,
        simplifyPoints(smoothed, SHAPE_TOLERANCE, getDistance)
    );
}

/**
 * Leaves out the points that change the part by less than the tolerance.
 */
export function simplifyPart(
    points: readonly CurvePoint[],
    part: CurvePart,
    tolerance: number
) {
    return replacePart(
        points,
        part,
        simplifyPoints(getPart(points, part), tolerance)
    );
}

/**
 * A standard curve as points, for a positive source.
 */
export function getStandardCurvePoints(
    curveType: ModulatorCurveType,
    isBipolar: boolean,
    isNegative: boolean
) {
    const [start, end] = isNegative ? [CURVE_RANGE, 0] : [0, CURVE_RANGE];
    switch (curveType) {
        case ModulatorCurveTypes.concave:
        case ModulatorCurveTypes.convex: {
            const curve = {
                curveType,
                bipolar: isBipolar,
                positive: !isNegative
            };
            return samplePoints(0, CURVE_RANGE, (position) => {
                const value = getCurveValue(curve, position);
                return isBipolar
                    ? CURVE_CENTER * (1 + value)
                    : CURVE_RANGE * value;
            });
        }

        case ModulatorCurveTypes.switch: {
            // The center is already on, and the negative direction is the exact opposite
            return [
                { x: 0, y: start },
                { x: CURVE_CENTER, y: start },
                { x: CURVE_CENTER, y: end },
                { x: CURVE_RANGE, y: end }
            ];
        }

        // Linear, and a source that lost its custom curve
        default: {
            return [
                { x: 0, y: start },
                { x: CURVE_RANGE, y: end }
            ];
        }
    }
}
