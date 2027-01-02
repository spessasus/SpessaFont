import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    ModulatorControllerSources,
    ModulatorCurveTypes,
    ModulatorSource
} from "spessasynth_core";
import { readCoreOutput } from "../test_utils/core_curve.ts";
import { getStandardCurvePoints } from "./standard_curve.ts";

const {
    noController,
    noteOnVelocity,
    noteOnKeyNum,
    polyPressure,
    channelPressure,
    pitchWheel,
    pitchWheelRange,
    modulationDepthRange
} = ModulatorControllerSources;

const MIDI_VALUES = Array.from({ length: 128 }, (_, i) => i);
const FINE_VALUES = Array.from({ length: 16_384 }, (_, i) => i);

/**
 * Every source with the values it can have in core.
 */
const SOURCES = [
    { source: "No Controller", index: noController, values: [0] },
    { source: "velocity", index: noteOnVelocity, values: MIDI_VALUES },
    { source: "key", index: noteOnKeyNum, values: MIDI_VALUES },
    { source: "poly pressure", index: polyPressure, values: MIDI_VALUES },
    { source: "pressure", index: channelPressure, values: MIDI_VALUES },
    { source: "pitch wheel", index: pitchWheel, values: FINE_VALUES },
    { source: "wheel range", index: pitchWheelRange, values: FINE_VALUES },
    {
        source: "depth range",
        index: modulationDepthRange,
        // Core rounds it to steps of 8
        values: FINE_VALUES.filter((value) => value % 8 === 0)
    },
    { source: "CC 1", index: 1, isCC: true, values: MIDI_VALUES }
] as const;

const CURVES = [false, true].flatMap((isBipolar) =>
    [false, true].flatMap((isNegative) =>
        (["linear", "concave", "convex", "switch"] as const).map((name) => ({
            name,
            isBipolar,
            isNegative
        }))
    )
);

interface CompareOptions {
    readonly name: (typeof CURVES)[number]["name"];
    readonly isBipolar: boolean;
    readonly isNegative: boolean;
}

/**
 * What core outputs for a standard curve, and for the custom curve made from it, which the editor
 * gives a positive source.
 */
function compareWithCore(
    { index, values, ...rest }: (typeof SOURCES)[number],
    { name, isBipolar, isNegative }: CompareOptions
) {
    const isCC = "isCC" in rest;
    const standard = new ModulatorSource(
        index,
        ModulatorCurveTypes[name],
        isCC,
        isBipolar,
        isNegative
    );
    const points = getStandardCurvePoints(standard);
    const custom = new ModulatorSource(
        index,
        new CustomCurve(points, ""),
        isCC,
        isBipolar
    );
    return {
        points,
        expected: values.map((value) => readCoreOutput(standard, value)),
        actual: values.map((value) => readCoreOutput(custom, value))
    };
}

describe("getStandardCurvePoints", () => {
    describe.each(SOURCES)("for $source", (source) => {
        it.each(CURVES)(
            "follows core: $name, bipolar: $isBipolar, negative: $isNegative",
            (curve) => {
                const { points, expected, actual } = compareWithCore(
                    source,
                    curve
                );
                // Few enough to edit them by hand
                expect(points.length).toBeLessThan(50);
                let difference = 0;
                for (const [i, output] of actual.entries()) {
                    difference = Math.max(
                        difference,
                        Math.abs(output - expected[i])
                    );
                }
                expect(difference).toBeLessThan(
                    curve.isBipolar ? 0.0035 : 0.0017
                );
            }
        );
    });

    it.each(CURVES)(
        "keeps No Controller at 1: $name, bipolar: $isBipolar, negative: $isNegative",
        (curve) => {
            const { expected, actual } = compareWithCore(SOURCES[0], curve);
            expect(expected).toEqual([1]);
            expect(actual).toEqual([1]);
        }
    );

    it.each(
        CURVES.filter(({ name, isBipolar }) => isBipolar && name !== "switch")
    )(
        "keeps the middle of a bipolar source at exactly 0: $name, negative: $isNegative",
        (curve) => {
            const { actual } = compareWithCore(SOURCES[1], curve);
            expect(actual[64]).toBe(0);
        }
    );

    it.each(CURVES.filter(({ name }) => name === "linear"))(
        "is exact for a linear curve: bipolar: $isBipolar, negative: $isNegative",
        (curve) => {
            const { expected, actual } = compareWithCore(SOURCES[1], curve);
            expect(actual).toEqual(expected);
        }
    );
});
