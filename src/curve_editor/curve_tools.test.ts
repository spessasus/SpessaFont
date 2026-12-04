import { describe, expect, it } from "vitest";
import {
    type ModulatorCurveType,
    ModulatorCurveTypes,
    ModulatorSource
} from "spessasynth_core";
import {
    CURVE_CENTER,
    CURVE_RANGE,
    type CurvePoint,
    getCurveY,
    inputToX,
    isSamePoints,
    MAX_CURVE_POINTS,
    reverseInput
} from "./curve_points.ts";
import {
    applyShape,
    type CurvePart,
    fitPart,
    flipPart,
    getStandardCurvePoints,
    mirrorPart,
    reversePart,
    simplifyPart,
    smoothPart
} from "./curve_tools.ts";

const RISING: readonly CurvePoint[] = [
    { x: 0, y: 0 },
    { x: CURVE_RANGE, y: CURVE_RANGE }
];
const FALLING: readonly CurvePoint[] = [
    { x: 0, y: CURVE_RANGE },
    { x: CURVE_RANGE, y: 0 }
];
/**
 * Off below the center and on from it up.
 */
const SWITCH: readonly CurvePoint[] = [
    { x: 0, y: 0 },
    { x: CURVE_CENTER, y: 0 },
    { x: CURVE_CENTER, y: CURVE_RANGE },
    { x: CURVE_RANGE, y: CURVE_RANGE }
];

const whole = (points: readonly CurvePoint[]): CurvePart => ({
    first: 0,
    last: points.length - 1
});

const MIDI_XS = Array.from({ length: 128 }, (_, i) => inputToX(i));

describe("applyShape", () => {
    it.each(["linear", "concave", "convex", "sCurve", "steps"] as const)(
        "goes from the first to the last value of the part: %s",
        (shape) => {
            const points = [
                { x: 0, y: 300 },
                { x: 2000, y: 9000 },
                { x: 5000, y: 100 },
                { x: 12_001, y: 2000 },
                { x: CURVE_RANGE, y: 0 }
            ];
            const part = { first: 1, last: 3 };
            const result = applyShape(points, part, shape, 1, 4);
            const { first, last } = result.part;
            expect(result.points[first]).toEqual(points[1]);
            expect(result.points[last]).toEqual(points[3]);
        }
    );

    it("sags when concave and bulges when convex, rising and falling", () => {
        for (const points of [RISING, FALLING]) {
            const getMiddle = (shape: "concave" | "convex") => {
                const result = applyShape(points, whole(points), shape, 1, 2);
                return getCurveY(result.points, CURVE_CENTER);
            };
            expect(getMiddle("concave")).toBeLessThan(CURVE_RANGE / 4);
            expect(getMiddle("convex")).toBeGreaterThan((CURVE_RANGE / 4) * 3);
        }
    });

    it("bends less with a smaller amount, down to a straight line", () => {
        const getMiddle = (amount: number) =>
            getCurveY(
                applyShape(RISING, whole(RISING), "concave", amount, 2).points,
                CURVE_CENTER
            );
        expect(getMiddle(0)).toBe(CURVE_CENTER);
        expect(getMiddle(0.5)).toBeLessThan(getMiddle(0));
        expect(getMiddle(1)).toBeLessThan(getMiddle(0.5));
    });

    it("makes steps of the same width, the last one at the last value", () => {
        const { points } = applyShape(RISING, whole(RISING), "steps", 1, 3);
        const counts = new Map<number, number>();
        for (let x = 0; x < CURVE_RANGE; x++) {
            const y = getCurveY(points, x);
            counts.set(y, (counts.get(y) ?? 0) + 1);
        }
        expect([...counts]).toEqual([
            [0, 5461],
            [CURVE_CENTER, 5462],
            [CURVE_RANGE, 5461]
        ]);
    });

    it("uses the full output for a whole curve that is flat", () => {
        const flat = RISING.map(({ x }) => ({ x, y: 5000 }));
        const { points } = applyShape(flat, whole(flat), "linear", 1, 2);
        expect(points).toEqual(RISING);
    });

    it("leaves a flat part of a curve flat", () => {
        const points = [
            { x: 0, y: 0 },
            { x: 5000, y: 700 },
            { x: 9000, y: 700 },
            { x: CURVE_RANGE, y: 0 }
        ];
        const part = { first: 1, last: 2 };
        expect(applyShape(points, part, "convex", 1, 2).points).toEqual(points);
    });
});

describe("reversePart", () => {
    it("plays the part from right to left, with its steps", () => {
        const points = [
            { x: 0, y: 0 },
            { x: 1000, y: 100 },
            { x: 1500, y: 200 },
            { x: 1500, y: 300 },
            { x: 3000, y: 400 },
            { x: CURVE_RANGE, y: 0 }
        ];
        const result = reversePart(points, { first: 1, last: 4 });
        expect(result.points).toEqual([
            points[0],
            { x: 1000, y: 400 },
            { x: 2500, y: 300 },
            { x: 2500, y: 200 },
            { x: 3000, y: 100 },
            points[5]
        ]);
    });
});

describe("flipPart", () => {
    it("stays in the output range of the part", () => {
        const points = [
            { x: 0, y: 0 },
            { x: 1000, y: 5000 },
            { x: 2000, y: 9000 },
            { x: 3000, y: 6000 },
            { x: CURVE_RANGE, y: CURVE_RANGE }
        ];
        const result = flipPart(points, { first: 1, last: 3 });
        expect(result.points.map((p) => p.y)).toEqual([
            0,
            9000,
            5000,
            8000,
            CURVE_RANGE
        ]);
    });
});

describe("mirrorPart", () => {
    const points = [
        { x: 0, y: 0 },
        { x: 4000, y: 6000 },
        { x: CURVE_CENTER, y: CURVE_CENTER },
        { x: 10_000, y: 1000 },
        { x: CURVE_RANGE, y: 2000 }
    ];

    it("copies the kept half of a unipolar curve", () => {
        const left = mirrorPart(points, whole(points), "left", false).points;
        expect(left).toEqual([
            ...points.slice(0, 3),
            { x: CURVE_RANGE - 4000, y: 6000 },
            { x: CURVE_RANGE, y: 0 }
        ]);
        const right = mirrorPart(points, whole(points), "right", false).points;
        expect(right).toEqual([
            { x: 0, y: 2000 },
            { x: CURVE_RANGE - 10_000, y: 1000 },
            ...points.slice(2)
        ]);
    });

    it("turns the copy upside down for a bipolar source", () => {
        const left = mirrorPart(points, whole(points), "left", true).points;
        expect(left).toEqual([
            ...points.slice(0, 3),
            { x: CURVE_RANGE - 4000, y: CURVE_RANGE - 6000 },
            { x: CURVE_RANGE, y: CURVE_RANGE }
        ]);
    });

    it("keeps a bipolar switch, whose other half is the opposite already", () => {
        for (const half of ["left", "right"] as const) {
            const result = mirrorPart(SWITCH, whole(SWITCH), half, true);
            expect(result.points).toEqual(SWITCH);
        }
    });

    it("does not turn a part of a bipolar curve upside down", () => {
        const part = { first: 2, last: 4 };
        const results = [true, false].map(
            (value) => mirrorPart(points, part, "left", value).points
        );
        expect(results[0]).toEqual(results[1]);
    });

    it("copies a half without the other side of a step in the middle", () => {
        const left = mirrorPart(SWITCH, whole(SWITCH), "left", false);
        expect(left.points.every((p) => p.y === 0)).toBe(true);
        const right = mirrorPart(SWITCH, whole(SWITCH), "right", false);
        expect(right.points.every((p) => p.y === CURVE_RANGE)).toBe(true);
    });

    it.each([0, 1])("keeps a part that is %i wide", (width) => {
        const narrow = [
            { x: 0, y: 0 },
            { x: CURVE_RANGE - width, y: 100 },
            { x: CURVE_RANGE, y: 900 }
        ];
        const part = { first: 1, last: 2 };
        for (const half of ["left", "right"] as const) {
            const result = mirrorPart(narrow, part, half, false);
            expect(result).toEqual({ points: narrow, part });
        }
    });
});

describe("fitPart", () => {
    const points = [
        { x: 0, y: 4000 },
        { x: 1000, y: 5000 },
        { x: CURVE_RANGE, y: 6000 }
    ];

    it("stretches the output to the new lowest and highest value", () => {
        const result = fitPart(points, whole(points), 0, CURVE_RANGE);
        expect(result.points.map((p) => p.y)).toEqual([
            0,
            CURVE_CENTER,
            CURVE_RANGE
        ]);
    });

    it.each([
        ["keeps", 4000, 4000],
        ["raises", 1000, 2000],
        ["lowers", 9000, 8000]
    ])("%s a flat part at %i", (_, y, expected) => {
        const flat = RISING.map(({ x }) => ({ x, y }));
        const result = fitPart(flat, whole(flat), 2000, 8000);
        expect(result.points.map((p) => p.y)).toEqual([expected, expected]);
    });
});

describe("smoothPart", () => {
    it("turns a step into a slope and keeps the ends", () => {
        const { points } = smoothPart(SWITCH, whole(SWITCH));
        expect(points[0]).toEqual(SWITCH[0]);
        expect(points.at(-1)).toEqual(SWITCH.at(-1));
        const ys = points.map((p) => p.y);
        expect(ys).toEqual(ys.toSorted((a, b) => a - b));
        expect(new Set(points.map((p) => p.x)).size).toBe(points.length);
        // The places far from the step do not change
        expect(getCurveY(points, CURVE_CENTER / 2)).toBe(0);
    });

    it("leaves a straight line as it is", () => {
        expect(smoothPart(RISING, whole(RISING)).points).toEqual(RISING);
    });

    it("leaves a part as it is that has no place for a slope", () => {
        const part = { first: 1, last: 2 };
        expect(smoothPart(SWITCH, part)).toEqual({ points: SWITCH, part });
    });
});

describe("simplifyPart", () => {
    it("changes no output by more than the tolerance, also on steep lines", () => {
        // One point per MIDI value on a curve that gets steeper and steeper
        const measured = MIDI_XS.map((x) => ({
            x,
            y: Math.round(CURVE_RANGE * (x / CURVE_RANGE) ** 30)
        }));
        const tolerance = 160;
        const { points } = simplifyPart(measured, whole(measured), tolerance);
        expect(points.length).toBeLessThan(20);
        for (const { x } of measured) {
            const change = getCurveY(points, x) - getCurveY(measured, x);
            expect(Math.abs(change)).toBeLessThanOrEqual(tolerance);
        }
    });
});

describe("a curve with as many points as a file can store", () => {
    const full: readonly CurvePoint[] = [
        ...new Array<CurvePoint>(MAX_CURVE_POINTS - 1).fill(RISING[0]),
        RISING[1]
    ];

    it("stays as it is when a tool would add points", () => {
        const part = { first: full.length - 2, last: full.length - 1 };
        const shaped = applyShape(full, part, "concave", 1, 2);
        expect(isSamePoints(shaped.points, full)).toBe(true);
        // Most points are in the left half, then in the right one
        const left = mirrorPart(full, whole(full), "left", false);
        expect(isSamePoints(left.points, full)).toBe(true);
        const reversed = reverseInput(full);
        const right = mirrorPart(reversed, whole(full), "right", false);
        expect(isSamePoints(right.points, reversed)).toBe(true);
    });
});

/**
 * The output core computes for a standard curve, from 0 to 1, or from -1 to 1 when bipolar.
 */
function getCoreOutput(
    curveType: ModulatorCurveType,
    isBipolar: boolean,
    isNegative: boolean
) {
    const { curve } = new ModulatorSource(0, curveType);
    // Core has no public way to read a curve
    const tables = "tables" in curve ? curve.tables : undefined;
    const table: unknown = Array.isArray(tables)
        ? tables[(isBipolar ? 2 : 0) + (isNegative ? 1 : 0)]
        : undefined;
    if (!(table instanceof Float32Array)) {
        throw new TypeError("Core keeps its curves in another way now.");
    }
    return table;
}

describe("getStandardCurvePoints", () => {
    const curves = [false, true].flatMap((isBipolar) =>
        [false, true].flatMap((isNegative) =>
            (["linear", "concave", "convex", "switch"] as const).map(
                (name) => ({ name, isBipolar, isNegative })
            )
        )
    );

    it.each(curves)(
        "follows core within 0.3% at every MIDI value: $name, bipolar: $isBipolar, negative: $isNegative",
        ({ name, isBipolar, isNegative }) => {
            const curveType = ModulatorCurveTypes[name];
            const points = getStandardCurvePoints(
                curveType,
                isBipolar,
                isNegative
            );
            // Few enough to edit them by hand
            expect(points.length).toBeLessThan(50);
            const core = getCoreOutput(curveType, isBipolar, isNegative);
            const differences = MIDI_XS.map((x) => {
                const output = getCurveY(points, x) / CURVE_RANGE;
                const expected = isBipolar ? (core[x] + 1) / 2 : core[x];
                return Math.abs(output - expected);
            });
            expect(Math.max(...differences)).toBeLessThan(0.003);
        }
    );
});
