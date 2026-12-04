import {
    clampToRange,
    CURVE_RANGE,
    type CurvePoint,
    inputToX,
    outputToY,
    xToInput,
    yToOutput
} from "./curve_points.ts";

/**
 * Where a dragged point stops: anywhere, at whole MIDI values and percent, or on the grid lines.
 */
export type CurveSnap = "off" | "values" | "grid";

/**
 * The MIDI values with a vertical grid line.
 */
export const GRID_INPUTS = [0, 16, 32, 48, 64, 80, 96, 112, 127] as const;
const GRID_XS = GRID_INPUTS.map((input) => inputToX(input));
/**
 * The distance between two horizontal grid lines.
 */
export const GRID_Y_STEP = CURVE_RANGE / 8;

/**
 * The closest place the point may be at. The point may be outside of the graph, as a drag can
 * leave it.
 */
export function snapPoint(
    point: CurvePoint,
    snap: CurveSnap,
    isBipolar: boolean
) {
    const x = clampToRange(Math.round(point.x));
    const y = clampToRange(Math.round(point.y));
    switch (snap) {
        case "off": {
            return { x, y };
        }

        case "values": {
            return {
                x: inputToX(Math.round(xToInput(x))),
                y: outputToY(Math.round(yToOutput(y, isBipolar)), isBipolar)
            };
        }

        case "grid": {
            let closest = GRID_XS[0];
            for (const gridX of GRID_XS) {
                if (Math.abs(gridX - x) < Math.abs(closest - x)) {
                    closest = gridX;
                }
            }
            return {
                x: closest,
                y: Math.round(y / GRID_Y_STEP) * GRID_Y_STEP
            };
        }
    }
}
