import type { CustomCurvePoint } from "spessasynth_core";

/**
 * A point of a custom curve. Both axes go from 0 to `CURVE_RANGE`, in whole numbers.
 */
export type CurvePoint = Readonly<CustomCurvePoint>;

export const CURVE_RANGE = 16_384;
/**
 * The middle of the axes. A MIDI value of 64 is exactly there, and a bipolar source outputs 0.
 */
export const CURVE_CENTER = CURVE_RANGE / 2;
/**
 * The most points a file can store for a curve.
 */
export const MAX_CURVE_POINTS = 65_535;
/**
 * The output follows the input.
 */
export const STRAIGHT_LINE: readonly CurvePoint[] = [
    { x: 0, y: 0 },
    { x: CURVE_RANGE, y: CURVE_RANGE }
];

const CENTER_INPUT = 64;
const MAX_INPUT = 127;
/**
 * With this many decimals, every point has an input and an output of its own.
 */
const MAX_DECIMALS = 3;

export function clampToRange(value: number) {
    return Math.max(0, Math.min(CURVE_RANGE, value));
}

const DECIBEL_FACTOR = 5 / 12;

/**
 * The SoundFont 2 concave curve (SFe 4.0, section 7.2), from 0 to 1.
 */
export function concave(v: number) {
    return v >= 1 ? 1 : Math.min(1, -DECIBEL_FACTOR * Math.log10(1 - v));
}

/**
 * The SoundFont 2 convex curve (SFe 4.0, section 7.2), from 0 to 1.
 */
export function convex(v: number) {
    return v <= 0 ? 0 : Math.max(0, 1 + DECIBEL_FACTOR * Math.log10(v));
}

/**
 * The curve's y for an x, interpolated between its points like core does. At a vertical step the
 * last point with that x counts.
 */
export function getCurveY(points: readonly CurvePoint[], x: number) {
    const next = points.findIndex((p) => p.x > x);
    if (next === -1) {
        return points.at(-1)?.y ?? 0;
    }
    if (next === 0) {
        return points[0].y;
    }
    const a = points[next - 1];
    const b = points[next];
    return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

/**
 * The shortest way to write the number that still means the same stored one, so a point at 6%
 * reads 6 and not 6.006.
 */
function shorten(value: number, isSame: (shortened: number) => boolean) {
    for (let decimals = 0; decimals < MAX_DECIMALS; decimals++) {
        const shortened = Number(value.toFixed(decimals));
        if (isSame(shortened)) {
            return shortened;
        }
    }
    return Number(value.toFixed(MAX_DECIMALS));
}

/**
 * The x of a MIDI value from 0 to 127, which may have decimals. The upper half is stretched, so
 * that both 64 and 127 are exact (SFe 4.0, section 7.2).
 */
export function inputToX(input: number) {
    const x =
        input <= CENTER_INPUT
            ? (input * CURVE_CENTER) / CENTER_INPUT
            : CURVE_CENTER +
              (CURVE_CENTER * (input - CENTER_INPUT)) /
                  (MAX_INPUT - CENTER_INPUT);
    return clampToRange(Math.round(x));
}

/**
 * The MIDI value of an x, the opposite of `inputToX`.
 */
export function xToInput(x: number) {
    const input =
        x <= CURVE_CENTER
            ? (x * CENTER_INPUT) / CURVE_CENTER
            : CENTER_INPUT +
              ((x - CURVE_CENTER) * (MAX_INPUT - CENTER_INPUT)) / CURVE_CENTER;
    return shorten(input, (shortened) => inputToX(shortened) === x);
}

/**
 * The y of an output in percent: 0 to 100, or -100 to 100 for a bipolar source.
 */
export function outputToY(percent: number, isBipolar: boolean) {
    const y = isBipolar
        ? CURVE_CENTER + (percent * CURVE_CENTER) / 100
        : (percent * CURVE_RANGE) / 100;
    return clampToRange(Math.round(y));
}

/**
 * The output of a y in percent, the opposite of `outputToY`.
 */
export function yToOutput(y: number, isBipolar: boolean) {
    const percent = isBipolar
        ? ((y - CURVE_CENTER) * 100) / CURVE_CENTER
        : (y * 100) / CURVE_RANGE;
    return shorten(
        percent,
        (shortened) => outputToY(shortened, isBipolar) === y
    );
}

/**
 * The points with one at each end of the input, which a file may leave out. The curve keeps its
 * first and last value there, so nothing changes.
 */
export function fillEnds(points: readonly CurvePoint[]) {
    const first = points.at(0);
    const last = points.at(-1);
    if (!first || !last || points.length > MAX_CURVE_POINTS - 2) {
        return points;
    }
    const filled = [...points];
    if (first.x > 0) {
        filled.unshift({ x: 0, y: first.y });
    }
    if (last.x < CURVE_RANGE) {
        filled.push({ x: CURVE_RANGE, y: last.y });
    }
    return filled.length === points.length ? points : filled;
}

/**
 * The points as a negative source reads them, from the end to the start. Doing it twice gives
 * the same points back.
 *
 * Exactly at a vertical step core plays the last stored point, which is the one before the step
 * here. So a step drawn at 64 starts with 65. We keep that and do not move the stored point by
 * one, as a curve from a file can have real points that close, which would look like a step.
 */
export function reverseInput(points: readonly CurvePoint[]) {
    return points.toReversed().map(({ x, y }) => ({ x: CURVE_RANGE - x, y }));
}

export function isSamePoints(
    a: readonly CurvePoint[],
    b: readonly CurvePoint[]
) {
    return (
        a === b ||
        (a.length === b.length &&
            a.every((p, i) => p.x === b[i].x && p.y === b[i].y))
    );
}
