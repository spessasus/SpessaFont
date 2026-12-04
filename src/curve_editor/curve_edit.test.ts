import { describe, expect, it } from "vitest";
import { CustomCurve } from "spessasynth_core";
import {
    CURVE_RANGE,
    type CurvePoint,
    fillEnds,
    MAX_CURVE_POINTS
} from "./curve_points.ts";
import {
    addPoint,
    deletePoints,
    findPoint,
    getPointsInBox,
    movePoints
} from "./curve_edit.ts";

const START = { x: 0, y: 0 };
const END = { x: CURVE_RANGE, y: CURVE_RANGE };

/**
 * A step up in the middle, with a point on each side of it.
 */
const STEP: readonly CurvePoint[] = [
    START,
    { x: 4000, y: 1000 },
    { x: 8000, y: 1000 },
    { x: 8000, y: 9000 },
    { x: 12_000, y: 9000 },
    END
];

describe("addPoint", () => {
    it("adds a point on a step after the step, so it is what plays there", () => {
        const added = addPoint(STEP, { x: 8000, y: 5000 });
        expect(added?.index).toBe(4);
        expect(added?.points[4]).toEqual({ x: 8000, y: 5000 });
    });

    it("keeps the ends first and last when the new point is at their input", () => {
        const points = [START, END];
        const left = { x: 0, y: 5000 };
        const right = { x: CURVE_RANGE, y: 5000 };
        expect(addPoint(points, left)?.points).toEqual([START, left, END]);
        expect(addPoint(points, right)?.points).toEqual([START, right, END]);
    });

    it("adds nothing to a curve with as many points as a file can store", () => {
        const points = Array.from({ length: MAX_CURVE_POINTS }, () => START);
        expect(addPoint(points, { x: 5, y: 5 })).toBeUndefined();
    });

    it("keeps a nearly full curve valid that has no room for its ends", () => {
        const length = MAX_CURVE_POINTS - 1;
        const points = fillEnds(
            Array.from({ length }, () => ({ x: 100, y: 5 }))
        );
        const added = addPoint(points, { x: 50, y: 5 })?.points ?? points;
        expect(() => new CustomCurve(added, "")).not.toThrow();
    });
});

describe("movePoints", () => {
    it("stops a point at its neighbors, which makes a step", () => {
        const selection = new Set([1]);
        expect(movePoints(STEP, selection, { x: 9000, y: 0 })[1]).toEqual({
            x: 8000,
            y: 1000
        });
        expect(movePoints(STEP, selection, { x: -9000, y: 0 })[1]).toEqual({
            x: 0,
            y: 1000
        });
    });

    it("does not let the sides of a step pass each other", () => {
        expect(movePoints(STEP, new Set([2]), { x: 500, y: 0 })).toEqual(STEP);
        expect(movePoints(STEP, new Set([3]), { x: -500, y: 0 })).toEqual(STEP);
    });

    it("keeps the shape of several points when the first one is stopped", () => {
        // The point at 12,000 could go on to the end
        const moved = movePoints(STEP, new Set([1, 4]), { x: 9000, y: 9000 });
        expect(moved[1]).toEqual({ x: 8000, y: 1000 + 7384 });
        expect(moved[4]).toEqual({ x: 16_000, y: CURVE_RANGE });
    });

    it("moves a whole step together", () => {
        const moved = movePoints(STEP, new Set([2, 3]), { x: -9000, y: -9000 });
        expect(moved.slice(1, 5)).toEqual([
            { x: 4000, y: 1000 },
            { x: 4000, y: 0 },
            { x: 4000, y: 8000 },
            { x: 12_000, y: 9000 }
        ]);
    });

    it("moves the ends only up and down", () => {
        const moved = movePoints(STEP, new Set([0, 1]), { x: 500, y: 600 });
        expect(moved[0]).toEqual({ x: 0, y: 600 });
        expect(moved[1]).toEqual({ x: 4500, y: 1600 });
    });

    it("can't move a curve up that reaches the top, only sideways", () => {
        const all = new Set(STEP.keys());
        const moved = movePoints(STEP, all, { x: 100, y: 100 });
        expect(moved.map((p) => p.y)).toEqual(STEP.map((p) => p.y));
        expect(moved[1].x).toBe(4100);
    });
});

describe("deletePoints", () => {
    it("keeps the ends when everything is selected", () => {
        const all = new Set(STEP.keys());
        expect(deletePoints(STEP, all)).toEqual([START, END]);
    });
});

describe("findPoint", () => {
    // A graph that is twice as wide as high, with 10 units to a pixel going up
    const pixels = { x: 0.2, y: 0.1 };

    it("measures the distance in pixels, not in units", () => {
        // Both are 100 units away
        const above = { x: 4000, y: 1100 };
        const beside = { x: 4100, y: 1000 };
        expect(findPoint(STEP, above, pixels, 10)).toBe(1);
        expect(findPoint(STEP, beside, pixels, 10)).toBeUndefined();
    });

    it("finds the closest of several points in reach", () => {
        const place = { x: 8000, y: 5100 };
        expect(findPoint(STEP, place, pixels, 10_000)).toBe(3);
    });

    it("finds the point that moves sideways where it lies on an end", () => {
        const points = [START, START, END, END];
        expect(findPoint(points, START, pixels, 10)).toBe(1);
        expect(findPoint(points, END, pixels, 10)).toBe(2);
    });
});

describe("getPointsInBox", () => {
    it("finds the same points whichever corner the box starts from", () => {
        const bottomLeft = { x: 3000, y: 500 };
        const topRight = { x: 8000, y: 2000 };
        const topLeft = { x: 3000, y: 2000 };
        const bottomRight = { x: 8000, y: 500 };
        for (const [a, b] of [
            [bottomLeft, topRight],
            [topRight, bottomLeft],
            [topLeft, bottomRight],
            [bottomRight, topLeft]
        ]) {
            expect(getPointsInBox(STEP, a, b)).toEqual(new Set([1, 2]));
        }
    });
});
