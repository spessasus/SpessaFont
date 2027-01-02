import { beforeEach, describe, expect, it } from "vitest";
import { CustomCurve } from "spessasynth_core";
import {
    clampToRange,
    CURVE_RANGE,
    type CurvePoint,
    END_INPUT,
    fillEnds,
    getCurveY,
    inputToX,
    LAST_MIDI_X,
    MAX_CURVE_POINTS,
    outputToY,
    reverseInput,
    xToInput,
    yToOutput
} from "./curve_points.ts";
import { readCoreY } from "../test_utils/core_curve.ts";
import { addPoint, deletePoints, movePoints } from "./curve_edit.ts";
import { applyStroke, extendStroke, startStroke } from "./curve_stroke.ts";
import { formatCurveText, parseCurveText } from "./curve_text.ts";
import {
    applyShape,
    type CurvePart,
    fitPart,
    flipPart,
    mirrorPart,
    reversePart,
    simplifyPart,
    smoothPart,
    type ToolResult
} from "./curve_tools.ts";

/**
 * Every x and y there is.
 */
const POSITIONS = Array.from({ length: CURVE_RANGE + 1 }, (_, i) => i);

describe("MIDI values and percent", () => {
    it("gives every x back from its MIDI value", () => {
        expect(POSITIONS.filter((x) => inputToX(xToInput(x)) !== x)).toEqual(
            []
        );
    });

    it.each([false, true])(
        "gives every y back from its percent (bipolar: %s)",
        (isBipolar) => {
            const wrong = POSITIONS.filter(
                (y) => outputToY(yToOutput(y, isBipolar), isBipolar) !== y
            );
            expect(wrong).toEqual([]);
        }
    );

    it("shows whole inputs and percent without decimals", () => {
        const inputs = Array.from({ length: END_INPUT + 1 }, (_, i) => i);
        expect(inputs.map((input) => xToInput(inputToX(input)))).toEqual(
            inputs
        );
        const outputs = Array.from({ length: 201 }, (_, i) => i - 100);
        expect(
            outputs.map((output) => yToOutput(outputToY(output, true), true))
        ).toEqual(outputs);
    });

    it("puts a MIDI value where the bank format does", () => {
        const inputs = [0, 1, 64, 65, 126, 127, END_INPUT];
        expect(inputs.map((input) => inputToX(input))).toEqual([
            0,
            128,
            8192,
            8320,
            16_128,
            LAST_MIDI_X,
            CURVE_RANGE
        ]);
        expect(LAST_MIDI_X).toBe(16_256);
    });
});

describe("fillEnds", () => {
    it("adds the ends a file leaves out, with the same output", () => {
        const points = [
            { x: 100, y: 5 },
            { x: 200, y: 6 }
        ];
        expect(fillEnds(points)).toEqual([
            { x: 0, y: 5 },
            ...points,
            { x: CURVE_RANGE, y: 6 }
        ]);
    });

    it("gives a curve with both ends back as it is", () => {
        const points = [
            { x: 0, y: 5 },
            { x: CURVE_RANGE, y: 6 }
        ];
        expect(fillEnds(points)).toBe(points);
    });

    it("does not make a curve too long for a file", () => {
        const length = MAX_CURVE_POINTS - 1;
        const points = Array.from({ length }, () => ({ x: 100, y: 5 }));
        expect(fillEnds(points).length).toBeLessThanOrEqual(MAX_CURVE_POINTS);
    });
});

function expectValidCurve(points: readonly CurvePoint[]) {
    // It throws for points a file can't store
    expect(new CustomCurve(points, "").pointCount).toBe(points.length);
    expect(points[0].x).toBe(0);
    expect(points.at(-1)?.x).toBe(CURVE_RANGE);
}

describe("random curves", () => {
    const CURVE_COUNT = 400;

    // The same numbers on every run
    let seed = 1;
    beforeEach(() => {
        seed = 1;
    });

    /**
     * A whole number from 0 to the maximum.
     */
    function random(max: number) {
        seed = (seed * 16_807) % 2_147_483_647;
        return seed % (max + 1);
    }

    function randomPoint() {
        return { x: random(CURVE_RANGE), y: random(CURVE_RANGE) };
    }

    function randomCurve(): readonly CurvePoint[] {
        // Spread out, on a few places (which makes steps, also at the ends) or all close together
        const [from, to, distance] = [
            [0, CURVE_RANGE, 1],
            [0, CURVE_RANGE, CURVE_RANGE / 4],
            [random(1) * (CURVE_RANGE - 3), 3, 1]
        ][random(2)];
        const xs = Array.from(
            { length: random(12) },
            () => from + random(to / distance) * distance
        );
        // Some are flat
        const height = random(3) === 0 ? 0 : CURVE_RANGE;
        const lowest = random(CURVE_RANGE - height);
        return [0, ...xs.toSorted((a, b) => a - b), CURVE_RANGE].map((x) => ({
            x,
            y: lowest + random(height)
        }));
    }

    function randomPart(points: readonly CurvePoint[]) {
        const end = points.length - 1;
        const first = random(1) * random(end);
        return {
            first,
            last: random(1) === 0 ? end : first + random(end - first)
        };
    }

    function randomSelection(points: readonly CurvePoint[]) {
        const indexes = points.map((_, i) => i);
        return new Set(indexes.filter(() => random(1) === 0));
    }

    it("have the output the synthesizer reads", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            // A file can leave out the ends
            const all = randomCurve();
            const points = all.length > 3 ? all.slice(1, -1) : all;
            const curve = new CustomCurve(points, "");
            const places = [0, CURVE_RANGE, random(CURVE_RANGE)];
            for (const x of [...places, ...points.map((p) => p.x)]) {
                expect(getCurveY(points, x)).toBeCloseTo(
                    readCoreY(curve, x),
                    2
                );
            }
        }
    });

    it("sound the same with their ends filled", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            const points = randomCurve().slice(1);
            const filled = fillEnds(points);
            expectValidCurve(filled);
            const x = random(CURVE_RANGE);
            expect(getCurveY(filled, x)).toBe(getCurveY(points, x));
        }
    });

    it("are the same after reversing the input twice", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            const points = randomCurve();
            const reversed = reverseInput(points);
            expectValidCurve(reversed);
            expect(reverseInput(reversed)).toEqual(points);
        }
    });

    it.each([false, true])(
        "are the same after writing and reading them as text (bipolar: %s)",
        (isBipolar) => {
            for (let i = 0; i < CURVE_COUNT; i++) {
                const points = randomCurve();
                const text = formatCurveText(points, isBipolar);
                expect(parseCurveText(text, isBipolar)).toEqual({
                    kind: "points",
                    points
                });
            }
        }
    );

    it("stay valid when a point is added", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            const points = randomCurve();
            const point = {
                ...randomPoint(),
                x: [0, CURVE_RANGE, random(CURVE_RANGE)][random(2)]
            };
            const added = addPoint(points, point);
            if (!added) {
                throw new Error("The curve has room for a point.");
            }
            expectValidCurve(added.points);
            expect(added.points[added.index]).toEqual(point);
            expect(added.points.toSpliced(added.index, 1)).toEqual(points);
        }
    });

    it("stay valid when points are moved, and the others stay", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            const points = randomCurve();
            const selection = randomSelection(points);
            const reach = [10, 1000, 2 * CURVE_RANGE][random(2)];
            const moved = movePoints(points, selection, {
                x: random(2 * reach) - reach,
                y: random(2 * reach) - reach
            });
            expectValidCurve(moved);
            expect(moved.filter((_, p) => !selection.has(p))).toEqual(
                points.filter((_, p) => !selection.has(p))
            );
        }
    });

    it("stay valid when points are deleted", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            const points = randomCurve();
            expectValidCurve(deletePoints(points, randomSelection(points)));
        }
    });

    it("stay valid when drawn over, and keep their output next to the line", () => {
        for (let i = 0; i < CURVE_COUNT; i++) {
            const points = randomCurve();
            // The curve joins the line within one MIDI value, often right at a point here
            const start = points[random(points.length - 1)].x + 128;
            const reach = [100, 1000, CURVE_RANGE][random(2)];
            const getPlace = (x: number) => ({
                x: clampToRange(x),
                y: random(CURVE_RANGE)
            });
            let stroke = startStroke(getPlace(start));
            for (let move = random(30); move >= 0; move--) {
                const moved = random(2 * reach) - (move % 2) * reach;
                stroke = extendStroke(stroke, getPlace(start + moved));
            }
            const drawn = applyStroke(points, stroke);
            expectValidCurve(drawn);
            const xs = stroke.points.map((p) => p.x);
            const left = Math.min(...xs) - 128;
            const right = Math.max(...xs) + 128;
            // A line that comes this close to an end replaces it
            const places = [left - 1, left, right, right + 1].filter(
                (x) => x > 0 && x < CURVE_RANGE
            );
            for (const x of places) {
                const change = getCurveY(drawn, x) - getCurveY(points, x);
                // A join below 0.25% of the graph is left out
                expect(Math.abs(change)).toBeLessThan(42);
            }
        }
    });

    const tools: Record<
        string,
        (points: readonly CurvePoint[], part: CurvePart) => ToolResult
    > = {
        shape: (points, part) =>
            applyShape(
                points,
                part,
                (["linear", "concave", "convex", "sCurve", "steps"] as const)[
                    random(4)
                ],
                random(10) / 10,
                2 + random(30)
            ),
        reverse: reversePart,
        flip: flipPart,
        mirror: (points, part) =>
            mirrorPart(
                points,
                part,
                random(1) === 0 ? "left" : "right",
                random(1) === 0
            ),
        fit: (points, part) =>
            fitPart(points, part, random(CURVE_RANGE), random(CURVE_RANGE)),
        smooth: smoothPart,
        simplify: (points, part) => simplifyPart(points, part, random(2000))
    };

    it.each(Object.entries(tools))(
        "stay valid and the same outside of the part with the tool: %s",
        (_, tool) => {
            for (let i = 0; i < CURVE_COUNT; i++) {
                const points = randomCurve();
                const part = randomPart(points);
                const result = tool(points, part);
                const { first, last } = result.part;
                expectValidCurve(result.points);
                expect(result.points.slice(0, first)).toEqual(
                    points.slice(0, part.first)
                );
                expect(result.points.slice(last + 1)).toEqual(
                    points.slice(part.last + 1)
                );
                // The part covers the same inputs as before
                expect(result.points[first].x).toBe(points[part.first].x);
                expect(result.points[last].x).toBe(points[part.last].x);
            }
        }
    );
});
