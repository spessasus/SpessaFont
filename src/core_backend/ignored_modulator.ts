import {
    GeneratorTypes,
    ModulatorControllerSources,
    ModulatorCurveTypes,
    ModulatorTransformTypes
} from "spessasynth_core";
import { ILLEGAL_CC_DESTINATIONS } from "../utils/midi_constants.ts";
import type { ModulatorLike } from "./modulator_like.ts";

/*
 * A modulator SFe 4.0 ignores (section 7.4), which core's SF2 writer leaves out and its reader
 * does not count. Core's `isIgnoredModulator` (internal). Keep the two the same.
 */

const KNOWN_DESTINATIONS = new Set<number>(Object.values(GeneratorTypes));
KNOWN_DESTINATIONS.delete(GeneratorTypes.invalid);
KNOWN_DESTINATIONS.delete(GeneratorTypes.endOper);

/**
 * Destinations core reads before a voice starts, which no modulator can change.
 */
const PRE_VOICE_GENERATORS = new Set<number>([
    GeneratorTypes.keyRange,
    GeneratorTypes.velRange,
    GeneratorTypes.keyNum,
    GeneratorTypes.velocity,
    GeneratorTypes.instrument,
    GeneratorTypes.sampleID,
    GeneratorTypes.instrumentMSB,
    GeneratorTypes.sampleIDMSB
]);

/**
 * Destinations that only work in instruments, which a preset zone ignores. Of the SFe generators,
 * they are the ones that pick one of a few values.
 */
const INSTRUMENT_ONLY_GENERATORS = new Set<number>([
    GeneratorTypes.startAddrsOffset,
    GeneratorTypes.endAddrOffset,
    GeneratorTypes.startloopAddrsOffset,
    GeneratorTypes.endloopAddrsOffset,
    GeneratorTypes.startAddrsCoarseOffset,
    GeneratorTypes.endAddrsCoarseOffset,
    GeneratorTypes.startloopAddrsCoarseOffset,
    GeneratorTypes.endloopAddrsCoarseOffset,
    GeneratorTypes.keyNum,
    GeneratorTypes.velocity,
    GeneratorTypes.sampleModes,
    GeneratorTypes.exclusiveClass,
    GeneratorTypes.overridingRootKey,
    GeneratorTypes.ignoreNoteOff,
    GeneratorTypes.vibLfoWaveform,
    GeneratorTypes.modLfoWaveform,
    GeneratorTypes.filterType
]);

/**
 * Destinations that are no plain values, whose modulators SFe 4.0 ignores too (section 7.1). Core
 * ignores them when it plays, but its SF2 writer keeps them, so `isIgnoredModulator` leaves them out.
 */
const UNPLAYED_DESTINATIONS = new Set<number>([
    GeneratorTypes.overridingRootKey,
    GeneratorTypes.exclusiveClass,
    GeneratorTypes.sampleModes
]);

/**
 * The general controllers a modulator may use, the rest are reserved.
 */
const GENERAL_SOURCES = new Set<number>([
    ModulatorControllerSources.noController,
    ModulatorControllerSources.noteOnVelocity,
    ModulatorControllerSources.noteOnKeyNum,
    ModulatorControllerSources.polyPressure,
    ModulatorControllerSources.channelPressure,
    ModulatorControllerSources.pitchWheel,
    ModulatorControllerSources.pitchWheelRange,
    ModulatorControllerSources.modulationDepthRange
]);

export function isInstrumentOnlyGenerator(generator: number) {
    return INSTRUMENT_ONLY_GENERATORS.has(generator);
}

/**
 * Whether core ignores the modulator: an unknown destination or transform, a destination no
 * modulator can change, an unknown source type, or an illegal or reserved controller as a source.
 * @param modulator the modulator
 * @param isPreset whether it is in a preset zone, which has fewer destinations
 */
export function isIgnoredModulator(modulator: ModulatorLike, isPreset = false) {
    return (
        !KNOWN_DESTINATIONS.has(modulator.destination) ||
        (isPreset && isInstrumentOnlyGenerator(modulator.destination)) ||
        PRE_VOICE_GENERATORS.has(modulator.destination) ||
        (modulator.transformType !== ModulatorTransformTypes.linear &&
            modulator.transformType !== ModulatorTransformTypes.absolute) ||
        [modulator.primarySource, modulator.secondarySource].some(
            (s) =>
                s.curveType > ModulatorCurveTypes.custom ||
                (s.isCC
                    ? ILLEGAL_CC_DESTINATIONS.includes(s.index)
                    : !GENERAL_SOURCES.has(s.index))
        )
    );
}

/**
 * Whether the modulator does nothing when the bank plays: the ignored ones, and those an SF2 file
 * keeps without any use.
 */
export function hasNoEffect(modulator: ModulatorLike, isPreset = false) {
    return (
        UNPLAYED_DESTINATIONS.has(modulator.destination) ||
        isIgnoredModulator(modulator, isPreset)
    );
}
