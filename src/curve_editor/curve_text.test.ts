import { describe, expect, it } from "vitest";
import {
    CURVE_RANGE,
    inputToX,
    LAST_MIDI_X,
    MAX_CURVE_POINTS,
    outputToY
} from "./curve_points.ts";
import { formatCurveText, parseCurveText } from "./curve_text.ts";

describe("formatCurveText", () => {
    it("writes MIDI values and percent, as a spreadsheet takes them", () => {
        const points = [
            { x: 0, y: CURVE_RANGE },
            { x: inputToX(100), y: CURVE_RANGE / 4 },
            { x: CURVE_RANGE, y: 0 }
        ];
        expect(formatCurveText(points, false)).toBe("0\t100\n100\t25\n128\t0");
        expect(formatCurveText(points, true)).toBe(
            "0\t100\n100\t-50\n128\t-100"
        );
    });
});

/**
 * A curve from 0% at 0 over the point to 100% at 128.
 */
const withPoint = (input: number, output: number) => ({
    kind: "points",
    points: [
        { x: 0, y: 0 },
        { x: inputToX(input), y: outputToY(output, false) },
        { x: CURVE_RANGE, y: CURVE_RANGE }
    ]
});

describe("parseCurveText", () => {
    it.each([
        ["a tab", "64.5\t30.5"],
        ["spaces", "  64.5   30.5  "],
        ["a comma", "64.5,30.5"],
        ["a comma and a space", "64.5, 30.5"],
        ["a semicolon", "64.5;30.5"],
        ["a tab and decimal commas", "64,5\t30,5"],
        ["a space and decimal commas", "64,5 30,5"],
        ["a semicolon and decimal commas", "64,5; 30,5"],
        ["a tab and a percent sign", "64.5\t30.5 %"]
    ])("reads a line with %s", (_, line) => {
        expect(parseCurveText(`0 0\n${line}\n128 100`, false)).toEqual(
            withPoint(64.5, 30.5)
        );
    });

    it("reads whole numbers with a comma between them as two numbers", () => {
        expect(parseCurveText("0,0\n64,50\n128,100", false)).toEqual(
            withPoint(64, 50)
        );
    });

    it("reads Windows line ends and skips empty lines", () => {
        expect(
            parseCurveText(
                "\r\n0\t0\r\n\r\n64\t50\r\n \t\r\n128\t100\r\n",
                false
            )
        ).toEqual(withPoint(64, 50));
    });

    it.each([
        ["up", "0 0\n64 10\n64 90\n128 0"],
        ["down", "128 0\n64 90\n64 10\n0 0"],
        ["in no order", "64 10\n64 90\n0 0\n128 0"]
    ])("sorts points that go %s and keeps the step", (_, text) => {
        expect(parseCurveText(text, false)).toEqual({
            kind: "points",
            points: [
                { x: 0, y: 0 },
                { x: 8192, y: outputToY(10, false) },
                { x: 8192, y: outputToY(90, false) },
                { x: CURVE_RANGE, y: 0 }
            ]
        });
    });

    it("keeps the first and last output up to the ends of the input", () => {
        expect(parseCurveText("10 25\n100 75", false)).toEqual({
            kind: "points",
            points: [
                { x: 0, y: CURVE_RANGE / 4 },
                { x: inputToX(10), y: CURVE_RANGE / 4 },
                { x: inputToX(100), y: (CURVE_RANGE / 4) * 3 },
                { x: CURVE_RANGE, y: (CURVE_RANGE / 4) * 3 }
            ]
        });
    });

    it("takes data up to the highest MIDI value and keeps the last output after it", () => {
        expect(parseCurveText("0 0\n127 100", false)).toEqual({
            kind: "points",
            points: [
                { x: 0, y: 0 },
                { x: LAST_MIDI_X, y: CURVE_RANGE },
                { x: CURVE_RANGE, y: CURVE_RANGE }
            ]
        });
    });

    it.each([
        ["words", "velocity\toutput"],
        ["one number", "64"],
        ["one decimal number", "64.5"],
        ["three numbers", "64 50 20"],
        ["three numbers and commas", "64,50,5"],
        ["three numbers, commas and a decimal point", "64.5,50,5"],
        ["four numbers and commas", "64,50,5,20"],
        ["an input above 128", "128.5 50"],
        ["a negative MIDI value", "-1 50"],
        ["an output above 100%", "64 100.5"],
        ["a negative output", "64 -1"]
    ])("names the line with %s, also after an empty line", (_, line) => {
        expect(parseCurveText(`0 0\r\n\r\n${line}\r\n127 100`, false)).toEqual({
            kind: "badLine",
            line: 3
        });
    });

    it("reads negative outputs down to -100% for a bipolar source", () => {
        expect(parseCurveText("0 -100\n128 +100", true)).toEqual({
            kind: "points",
            points: [
                { x: 0, y: 0 },
                { x: CURVE_RANGE, y: CURVE_RANGE }
            ]
        });
        expect(parseCurveText("0 -101\n127 100", true)).toEqual({
            kind: "badLine",
            line: 1
        });
    });

    it.each(["", "\n \n", "64 50"])("needs two points: %j", (text) => {
        expect(parseCurveText(text, false)).toEqual({ kind: "tooFew" });
    });

    it("refuses more points than a file can store", () => {
        const lines = new Array<string>(MAX_CURVE_POINTS).fill("0 0");
        expect(parseCurveText(lines.join("\n"), false).kind).toBe("points");
        expect(parseCurveText([...lines, "0 0"].join("\n"), false)).toEqual({
            kind: "tooMany"
        });
    });
});
