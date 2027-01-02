import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    ModulatorControllerSources,
    type ModulatorCurveType,
    ModulatorCurveTypes,
    ModulatorSource,
    type ModulatorSourceIndex
} from "spessasynth_core";
import { readCoreTable, readCoreY } from "../test_utils/core_curve.ts";
import { CURVE_CENTER, CURVE_RANGE } from "./curve_points.ts";
import { getStandardCurvePoints } from "./standard_curve.ts";

const { noteOnVelocity, pitchWheel, noController } = ModulatorControllerSources;
const DIRECTIONS = [false, true].flatMap((isBipolar) =>
    [false, true].map((isNegative) => ({ isBipolar, isNegative }))
);
const CURVES = DIRECTIONS.flatMap((direction) =>
    (["linear", "concave", "convex", "switch"] as const).map((name) => ({
        name,
        ...direction
    }))
);

/**
 * The outputs of a standard curve in core, and of the custom curve made from it.
 */
function compareWithCore(
    index: ModulatorSourceIndex,
    curveType: ModulatorCurveType,
    isBipolar: boolean,
    isNegative: boolean
) {
    const valueCount = index === pitchWheel ? 16_384 : 128;
    const source = new ModulatorSource(
        index,
        curveType,
        false,
        isBipolar,
        isNegative
    );
    const points = getStandardCurvePoints(source);
    const curve = new CustomCurve(points, "");
    const expected = readCoreTable(source, valueCount);
    const actual = Array.from(expected, (_, value) => {
        const y = readCoreY(curve, (value * CURVE_RANGE) / valueCount);
        return isBipolar ? (y - CURVE_CENTER) / CURVE_CENTER : y / CURVE_RANGE;
    });
    return { points, expected, actual };
}

describe("getStandardCurvePoints", () => {
    it.each(
        CURVES.flatMap((curve) => [
            { source: "velocity", index: noteOnVelocity, ...curve },
            { source: "pitch wheel", index: pitchWheel, ...curve }
        ])
    )(
        "follows core at every value of the source: $source, $name, bipolar: $isBipolar, negative: $isNegative",
        ({ index, name, isBipolar, isNegative }) => {
            const { points, expected, actual } = compareWithCore(
                index,
                ModulatorCurveTypes[name],
                isBipolar,
                isNegative
            );
            // Few enough to edit them by hand
            expect(points.length).toBeLessThan(50);
            // The last entry is for No Controller, which has a test of its own
            const differences = actual
                .slice(0, -1)
                .map((output, value) => Math.abs(output - expected[value]));
            expect(Math.max(...differences)).toBeLessThan(
                isBipolar ? 0.0035 : 0.0017
            );
        }
    );

    it.each(CURVES)(
        "keeps No Controller at 1: $name, bipolar: $isBipolar, negative: $isNegative",
        ({ name, isBipolar, isNegative }) => {
            const { expected, actual } = compareWithCore(
                noController,
                ModulatorCurveTypes[name],
                isBipolar,
                isNegative
            );
            expect(expected.at(-1)).toBe(1);
            expect(actual.at(-1)).toBe(1);
        }
    );

    it.each(
        CURVES.filter(({ name, isBipolar }) => isBipolar && name !== "switch")
    )(
        "keeps the middle of a bipolar source at exactly 0: $name, negative: $isNegative",
        ({ name, isBipolar, isNegative }) => {
            const { actual } = compareWithCore(
                noteOnVelocity,
                ModulatorCurveTypes[name],
                isBipolar,
                isNegative
            );
            expect(actual[64]).toBe(0);
        }
    );

    it.each(DIRECTIONS)(
        "is exact for a linear curve: bipolar: $isBipolar, negative: $isNegative",
        ({ isBipolar, isNegative }) => {
            const { expected, actual } = compareWithCore(
                noteOnVelocity,
                ModulatorCurveTypes.linear,
                isBipolar,
                isNegative
            );
            expect(actual.slice(0, -1)).toEqual([...expected.slice(0, -1)]);
        }
    );
});
