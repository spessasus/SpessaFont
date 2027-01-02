import {
    ModulatorControllerSources,
    type ModulatorCurveType,
    ModulatorCurveTypes
} from "spessasynth_core";
import type { ModulatorSourceView } from "../core_backend/entity_views.ts";
import {
    concave,
    convex,
    CURVE_CENTER,
    CURVE_RANGE,
    END_INPUT
} from "./curve_points.ts";
import { SHAPE_TOLERANCE, simplifyPoints } from "./curve_simplify.ts";

type StandardSource = Omit<ModulatorSourceView, "curveId">;

/**
 * The general controllers with 14-bit values, all other sources have 7-bit ones.
 */
const FINE_SOURCES = new Set<number>([
    ModulatorControllerSources.pitchWheel,
    ModulatorControllerSources.pitchWheelRange,
    ModulatorControllerSources.modulationDepthRange
]);

const SHAPES = new Map<ModulatorCurveType, (position: number) => number>([
    [ModulatorCurveTypes.concave, concave],
    [ModulatorCurveTypes.convex, convex]
]);

/**
 * The output core computes for a value of the source (SFe 4.0, section 7.2), from 0 to 1, or from
 * -1 to 1 when bipolar. The value is below the range.
 */
function getStandardOutput(
    { curveType, isBipolar }: StandardSource,
    isNegative: boolean,
    value: number,
    range: number
) {
    const getShape = SHAPES.get(curveType);
    const last = range - 1;
    // Only the switch reaches 1
    const highest = last / range;
    if (isBipolar) {
        const center = range / 2;
        // 0 at the center in both directions
        const position =
            (isNegative ? center - value : value - center) / center;
        const distance = Math.abs(position);
        return Math.min(
            highest,
            Math.sign(position) * (getShape?.(distance) ?? distance)
        );
    }
    const position = isNegative ? last - value : value;
    return getShape
        ? Math.min(highest, getShape(position / last))
        : position / range;
}

/**
 * The standard curve of a source as the points of a custom one for a positive source, with the same
 * output for every value the source has.
 */
export function getStandardCurvePoints(source: StandardSource) {
    const isNoController =
        !source.isCC &&
        source.index === ModulatorControllerSources.noController;
    // No Controller always outputs 1, in both directions
    const isNegative = source.isNegative && !isNoController;
    if (source.curveType === ModulatorCurveTypes.switch) {
        const [start, end] = isNegative ? [CURVE_RANGE, 0] : [0, CURVE_RANGE];
        // The center is already on, and the negative direction is the exact opposite
        return [
            { x: 0, y: start },
            { x: CURVE_CENTER, y: start },
            { x: CURVE_CENTER, y: end },
            { x: CURVE_RANGE, y: end }
        ];
    }

    const range =
        !source.isCC && FINE_SOURCES.has(source.index)
            ? CURVE_RANGE
            : END_INPUT;
    const points = Array.from({ length: range }, (_, value) => {
        const output = getStandardOutput(source, isNegative, value, range);
        return {
            x: (value * CURVE_RANGE) / range,
            y: Math.round(
                source.isBipolar
                    ? CURVE_CENTER * (1 + output)
                    : CURVE_RANGE * output
            )
        };
    });
    // No value is at the end of the input, only No Controller reads it
    points.push({ x: CURVE_RANGE, y: isNegative ? 0 : CURVE_RANGE });
    // The middle of a bipolar source stays exactly 0, so the halves of a bent curve are simplified on
    // their own
    const isBent = SHAPES.has(source.curveType);
    const middle = isBent && source.isBipolar ? range / 2 : 0;
    return [
        ...simplifyPoints(points.slice(0, middle + 1), SHAPE_TOLERANCE),
        ...simplifyPoints(points.slice(middle), SHAPE_TOLERANCE).slice(1)
    ];
}
