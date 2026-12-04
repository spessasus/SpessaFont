import { describe, expect, it } from "vitest";
import { CustomCurve } from "spessasynth_core";
import {
    CURVE_RANGE,
    type CurvePoint,
    getCurveY,
    MAX_CURVE_POINTS
} from "./curve_points.ts";
import { applyStroke, extendStroke, startStroke } from "./curve_stroke.ts";

function draw(...[start, ...places]: readonly CurvePoint[]) {
    let stroke = startStroke(start);
    for (const place of places) {
        stroke = extendStroke(stroke, place);
    }
    return stroke;
}

const FLAT: readonly CurvePoint[] = [
    { x: 0, y: 0 },
    { x: CURVE_RANGE, y: 0 }
];

describe("extendStroke", () => {
    it("replaces what was drawn when the pointer goes back over it", () => {
        const stroke = draw(
            { x: 1000, y: 0 },
            { x: 2000, y: 0 },
            { x: 3000, y: 0 },
            { x: 4000, y: 0 },
            { x: 1500, y: 9000 }
        );
        expect(stroke.points).toEqual([
            { x: 1000, y: 0 },
            { x: 1500, y: 9000 },
            { x: 4000, y: 0 }
        ]);
    });

    it("draws the same line from right to left", () => {
        const places = [
            { x: 1000, y: 500 },
            { x: 2000, y: 7000 },
            { x: 3000, y: 100 }
        ];
        expect(draw(...places.toReversed()).points).toEqual(places);
    });

    it("keeps the last place of a pointer that goes straight up", () => {
        const stroke = draw(
            { x: 1000, y: 0 },
            { x: 2000, y: 0 },
            { x: 2000, y: 5000 },
            { x: 2000, y: 9000 },
            { x: 3000, y: 9000 }
        );
        expect(stroke.points).toEqual([
            { x: 1000, y: 0 },
            { x: 2000, y: 9000 },
            { x: 3000, y: 9000 }
        ]);
    });
});

describe("applyStroke", () => {
    it("replaces only the part under the line", () => {
        const points = [
            FLAT[0],
            { x: 1000, y: 300 },
            { x: 6000, y: 8000 },
            { x: 15_000, y: 300 },
            FLAT[1]
        ];
        const drawn = applyStroke(
            points,
            draw({ x: 5000, y: 12_000 }, { x: 7000, y: 14_000 })
        );
        expect(drawn.slice(0, 2)).toEqual(points.slice(0, 2));
        expect(drawn.slice(-2)).toEqual(points.slice(-2));
        expect(getCurveY(drawn, 6000)).toBe(13_000);
    });

    it("leaves out a hand's shaking", () => {
        const shaky = Array.from({ length: 200 }, (_, i) => ({
            x: 2000 + i * 50,
            y: 2000 + i * 50 + (i % 3) * 20
        }));
        expect(applyStroke(FLAT, draw(...shaky)).length).toBeLessThan(10);
    });

    it("leaves out a hand's shaking on a steep line too", () => {
        const shaky = Array.from({ length: 100 }, (_, i) => ({
            x: 8000 + i * 10 + (i % 3) * 20,
            y: i * 160
        }));
        expect(applyStroke(FLAT, draw(...shaky)).length).toBeLessThan(10);
    });

    it("goes all the way to an end it comes close to", () => {
        const drawn = applyStroke(
            FLAT,
            draw({ x: 100, y: 5000 }, { x: CURVE_RANGE - 100, y: 9000 })
        );
        expect(drawn).toEqual([
            { x: 0, y: 5000 },
            { x: CURVE_RANGE, y: 9000 }
        ]);
    });

    it("draws a short line at one end without losing the other", () => {
        const atStart = draw({ x: 0, y: 5000 }, { x: 60, y: 5000 });
        expect(applyStroke(FLAT, atStart).at(-1)).toEqual(FLAT[1]);
        const atEnd = draw(
            { x: CURVE_RANGE, y: 5000 },
            { x: CURVE_RANGE - 60, y: 5000 }
        );
        expect(applyStroke(FLAT, atEnd)[0]).toEqual(FLAT[0]);
    });

    it("keeps a step where the curve starts to join the line", () => {
        const step = [
            { x: 0, y: 0 },
            { x: 1000, y: 0 },
            { x: 1000, y: 9000 },
            { x: CURVE_RANGE, y: 9000 }
        ];
        const toTheRight = draw({ x: 1128, y: 3000 }, { x: 9000, y: 3000 });
        expect(getCurveY(applyStroke(step, toTheRight), 999)).toBe(0);
        const toTheLeft = draw({ x: 872, y: 3000 }, { x: 300, y: 3000 });
        expect(getCurveY(applyStroke(step, toTheLeft), 1000)).toBe(9000);
    });

    it("adds no points next to a line that starts on the curve", () => {
        const drawn = applyStroke(
            FLAT,
            draw({ x: 5000, y: 0 }, { x: 6000, y: 9000 }, { x: 7000, y: 0 })
        );
        expect(drawn).toEqual([
            FLAT[0],
            { x: 5000, y: 0 },
            { x: 6000, y: 9000 },
            { x: 7000, y: 0 },
            FLAT[1]
        ]);
    });

    it("does not make a curve too long for a file", () => {
        const points = [
            ...new Array<CurvePoint>(MAX_CURVE_POINTS - 1).fill(FLAT[0]),
            FLAT[1]
        ];
        const drawn = applyStroke(
            points,
            draw({ x: 5000, y: 0 }, { x: 6000, y: 9000 }, { x: 7000, y: 0 })
        );
        expect(() => new CustomCurve(drawn, "")).not.toThrow();
    });
});
