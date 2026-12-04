import { describe, expect, it } from "vitest";
import { CURVE_RANGE, inputToX, outputToY } from "./curve_points.ts";
import { GRID_INPUTS, snapPoint } from "./curve_snap.ts";

describe("snapPoint", () => {
    it("keeps a point dragged off the graph at its edge", () => {
        const outside = { x: -500.5, y: CURVE_RANGE + 2000.5 };
        for (const snap of ["off", "values", "grid"] as const) {
            expect(snapPoint(outside, snap, false)).toEqual({
                x: 0,
                y: CURVE_RANGE
            });
        }
    });

    it("gives whole positions without snapping", () => {
        expect(snapPoint({ x: 100.4, y: 200.6 }, "off", true)).toEqual({
            x: 100,
            y: 201
        });
    });

    it("goes to the closest whole MIDI value and percent", () => {
        const point = { x: inputToX(99.6), y: outputToY(32.7, false) };
        expect(snapPoint(point, "values", false)).toEqual({
            x: inputToX(100),
            y: outputToY(33, false)
        });
    });

    it("goes to the whole percent of a bipolar source", () => {
        // This is 25.5% for a unipolar source
        const point = { x: 0, y: outputToY(-49, true) };
        expect(snapPoint(point, "values", true)).toEqual(point);
    });

    it("goes to the closest grid line", () => {
        expect(
            snapPoint(
                { x: inputToX(57), y: CURVE_RANGE / 2 + 900 },
                "grid",
                true
            )
        ).toEqual({ x: inputToX(64), y: CURVE_RANGE / 2 });
    });

    it("can reach every vertical grid line", () => {
        const reached = new Set<number>();
        for (let x = 0; x <= CURVE_RANGE; x++) {
            reached.add(snapPoint({ x, y: 0 }, "grid", false).x);
        }
        expect([...reached]).toEqual(
            GRID_INPUTS.map((input) => inputToX(input))
        );
    });
});
