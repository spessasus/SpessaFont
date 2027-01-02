import type { CustomCurve, ModulatorSource } from "spessasynth_core";

/*
 * What the synthesizer reads from a curve. Core has no public way to ask for it, so these use its
 * internals and throw when it keeps its curves in another way.
 */

/**
 * The output of a source while it has this value, from 0 to 127 or, for the sources core reads in
 * 14 bits, from 0 to 16383. No Controller has no value.
 */
export function readCoreOutput(source: ModulatorSource, value: number) {
    const getValue: unknown =
        "getValue" in source ? source.getValue : undefined;
    if (typeof getValue !== "function") {
        throw new TypeError("Core reads its sources in another way now.");
    }
    // What the method reads of a channel and a voice, each source set to the value
    const channel = {
        midiControllers: { [source.index]: value << 7 },
        polyPressures: [value],
        midiParameters: {
            pressure: value,
            // In semitones and in cents
            pitchWheelRange: value / 128,
            modulationDepth: value / 10.24
        }
    };
    const voice = { velocity: value, targetKey: value, midiNote: 0 };
    const output: unknown = Reflect.apply(getValue, source, [
        channel,
        value,
        voice
    ]);
    if (typeof output !== "number" || Number.isNaN(output)) {
        throw new TypeError("Core reads its sources in another way now.");
    }
    return output;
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
