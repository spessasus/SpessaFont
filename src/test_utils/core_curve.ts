import type { CustomCurve, ModulatorSource } from "spessasynth_core";

/*
 * What the synthesizer reads from a curve. Core has no public way to ask for it, so these use its
 * internals and throw when it keeps its curves in another way.
 */

/**
 * The outputs of a standard curve, one for each value of a source with this many values, and one
 * more for No Controller.
 */
export function readCoreTable(
    { curve, isBipolar, isNegative }: ModulatorSource,
    valueCount: 128 | 16_384
) {
    const tables = "tables" in curve ? curve.tables : undefined;
    const index =
        (valueCount === 128 ? 0 : 4) +
        (isBipolar ? 2 : 0) +
        (isNegative ? 1 : 0);
    const table: unknown = Array.isArray(tables) ? tables[index] : undefined;
    if (!(table instanceof Float32Array) || table.length !== valueCount + 1) {
        throw new TypeError("Core keeps its curves in another way now.");
    }
    return table;
}

/**
 * The y of a custom curve for a source value from 0 to 16384.
 */
export function readCoreY(curve: CustomCurve, x: number) {
    const getY: unknown = "getY" in curve ? curve.getY : undefined;
    if (typeof getY !== "function") {
        throw new TypeError("Core reads its curves in another way now.");
    }
    return Number(Reflect.apply(getY, curve, [x]));
}
