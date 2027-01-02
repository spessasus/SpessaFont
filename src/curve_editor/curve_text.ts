import {
    type CurvePoint,
    END_INPUT,
    fillEnds,
    inputToX,
    MAX_CURVE_POINTS,
    outputToY,
    xToInput,
    yToOutput
} from "./curve_points.ts";

const createLine = (decimalMark: string, separator: string) => {
    const number = String.raw`([+-]?(?:\d+(?:${decimalMark}\d+)?|\.\d+)(?:e[+-]?\d+)?)`;
    return new RegExp(
        String.raw`^\s*${number}(?:${separator})${number}\s*%?\s*$`,
        "i"
    );
};

/**
 * An input and an output on a line. They are apart by spaces, a tab (as a spreadsheet copies
 * them) or a semicolon, with a decimal point or comma.
 */
const SPACED_LINE = createLine("[.,]", String.raw`\s*;\s*|\s+`);
/**
 * With a comma between them a decimal comma would be read as a third column, or the other way
 * around, so only the point is one.
 */
const COMMA_LINE = createLine(String.raw`\.`, String.raw`\s*,\s*`);

/**
 * One point per line, its input (a MIDI value) and its output in percent.
 */
export function formatCurveText(
    points: readonly CurvePoint[],
    isBipolar: boolean
) {
    return points
        .map(({ x, y }) => `${xToInput(x)}\t${yToOutput(y, isBipolar)}`)
        .join("\n");
}

export type CurveTextResult =
    | { readonly kind: "points"; readonly points: readonly CurvePoint[] }
    /**
     * The first line that is not a point, counted from 1.
     */
    | { readonly kind: "badLine"; readonly line: number }
    | { readonly kind: "tooFew" }
    | { readonly kind: "tooMany" };

/**
 * Reads the points back. Measured data may come in any order, so they are sorted by input. The
 * two points of a step have the same one, and a list from the highest input down has them the
 * other way around.
 */
export function parseCurveText(
    text: string,
    isBipolar: boolean
): CurveTextResult {
    const points = new Array<CurvePoint>();
    const lowestOutput = isBipolar ? -100 : 0;
    for (const [i, line] of text.split("\n").entries()) {
        if (line.trim() === "") {
            continue;
        }
        const match = COMMA_LINE.exec(line) ?? SPACED_LINE.exec(line);
        const [input, output] = (match ?? [])
            .slice(1)
            .map((number) => Number(number.replace(",", ".")));
        if (
            !match ||
            input < 0 ||
            input > END_INPUT ||
            output < lowestOutput ||
            output > 100
        ) {
            return { kind: "badLine", line: i + 1 };
        }
        points.push({ x: inputToX(input), y: outputToY(output, isBipolar) });
    }
    if (points.length < 2) {
        return { kind: "tooFew" };
    }
    if (points[0].x > points[points.length - 1].x) {
        points.reverse();
    }
    const filled = fillEnds(points.toSorted((a, b) => a.x - b.x));
    return filled.length > MAX_CURVE_POINTS
        ? { kind: "tooMany" }
        : { kind: "points", points: filled };
}
