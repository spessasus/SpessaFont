import {
    CustomCurve,
    type CustomCurvePoint,
    GeneratorTypes,
    MIDIControllers,
    Modulator,
    type ModulatorSource,
    SPESSASYNTH_DEFAULT_MODULATORS
} from "spessasynth_core";
import { isSamePoints } from "../curve_editor/curve_points.ts";
import { isSFeModulator } from "./sfe_data.ts";
import type { ModulatorLike } from "./modulator_like.ts";
import {
    hasOwnDefaultModulators,
    isStandardList
} from "./resonance_compensation.ts";
import { isIgnoredModulator } from "./ignored_modulator.ts";

/*
 * SF2 mode hides the standard default modulators SF2 cannot store. An SF2 file with its own
 * default list (a DMOD chunk) only gets some of them back when core reads it: the envelope time
 * ones unless the list has a CC 72, 73 or 75 modulator, the variation send unless it has a CC 94
 * one, and none at all for an empty list. So an edit in SF2 mode drops the rest, or the bank
 * plays unlike the saved file. This is core's rule (`restoredDefaults` in its
 * sf2_compatibility.ts, internal there), keep the two the same.
 */

const ENVELOPE_TIMES = new Set<number>([
    MIDIControllers.attackTime,
    MIDIControllers.decayTime,
    MIDIControllers.releaseTime
]);

function hasController(m: ModulatorLike, controllers: ReadonlySet<number>) {
    return [m.primarySource, m.secondarySource].some(
        (s) => s.isCC && controllers.has(s.index)
    );
}

const VARIATION = new Set<number>([MIDIControllers.variationDepth]);

/**
 * Which standard default modulators core puts back when it reads an SF2 file with this default
 * list in its DMOD chunk.
 */
function getRestoreRule(defaults: readonly ModulatorLike[]) {
    // What the writer puts in the DMOD chunk, without what core ignores
    const stored = defaults.filter(
        (m) => !isSFeModulator(m) && !isIgnoredModulator(m)
    );
    const hasEnvelopeTime = stored.some((m) =>
        hasController(m, ENVELOPE_TIMES)
    );
    const hasVariation = stored.some((m) => hasController(m, VARIATION));
    return (m: ModulatorLike) =>
        stored.length > 0 &&
        (m.destination === GeneratorTypes.variationEffectsSend
            ? !hasVariation
            : !hasEnvelopeTime &&
              m.primarySource.isCC &&
              ENVELOPE_TIMES.has(m.primarySource.index));
}

/**
 * The default list as an SF2 save and load give it back, for SF2 mode. A list that writes no DMOD
 * comes back whole, as do the modulators SF2 stores and hidden ones of the bank's own (SFe data
 * the save warns about). Core adds the restored standard ones a list lacks.
 */
export function getSF2DefaultModulators(defaults: readonly Modulator[]) {
    // A list whose shown part is the standard one again gets its hidden defaults back, as an
    // earlier edit in SF2 mode may have dropped them
    const full = [...defaults, ...getMissingHiddenDefaults(defaults)];
    if (!hasOwnDefaultModulators(full)) {
        return full;
    }
    const isRestored = getRestoreRule(defaults);
    const kept = defaults.filter(
        (m) =>
            !isSFeModulator(m) ||
            SPESSASYNTH_DEFAULT_MODULATORS.every(
                (d) => !Modulator.isIdentical(d, m, true)
            ) ||
            isRestored(m)
    );
    return [...kept, ...getMissingDefaults(kept, isRestored)];
}

/**
 * Whether the modulator is the standard one with another curve, polarity or amount source. Core
 * takes the two as different modulators and plays both, while of two that only differ in the
 * amount it plays the last one.
 */
function isOwnVersion(standard: Modulator, m: Modulator) {
    return (
        standard.destination === m.destination &&
        standard.primarySource.isCC === m.primarySource.isCC &&
        standard.primarySource.index === m.primarySource.index &&
        !Modulator.isIdentical(standard, m)
    );
}

/**
 * Copies of the wanted standard default modulators that the list lacks. The bank's own version of
 * one stands in for it, or the controller would act twice.
 */
function getMissingDefaults(
    defaults: readonly Modulator[],
    isWanted: (standard: Modulator) => boolean
) {
    return SPESSASYNTH_DEFAULT_MODULATORS.filter(
        (d) =>
            isWanted(d) &&
            defaults.every(
                (m) => !Modulator.isIdentical(d, m, true) && !isOwnVersion(d, m)
            )
    ).map((d) => Modulator.copyFrom(d));
}

/**
 * The standard default modulators SF2 mode hides, which a reset there puts back where they are
 * missing.
 */
export function getMissingHiddenDefaults(defaults: readonly Modulator[]) {
    return getMissingDefaults(defaults, (d) => isSFeModulator(d));
}

/**
 * The points of the source's custom curve, none for a built-in one.
 */
export function getSourcePoints({
    curve
}: ModulatorSource): readonly CustomCurvePoint[] {
    return curve instanceof CustomCurve ? curve.points : [];
}

/**
 * The default modulators an SF2 save loses, SFe data the bank check and SF2 mode warn about.
 * The standard ones come back when the list writes no DMOD chunk, and otherwise the ones core
 * restores for that list. A twin counts too, the exception for twins is for zones.
 * @param defaults the list, of core modulators or views
 * @param getPoints gives the points of a source's custom curve, `getSourcePoints` for core's
 */
export function getLostSFeDefaultModulators<T extends ModulatorLike>(
    defaults: readonly T[],
    getPoints: (
        source: T["primarySource"] | T["secondarySource"]
    ) => readonly CustomCurvePoint[]
) {
    const isSameSource = (
        standard: ModulatorSource,
        source: T["primarySource"] | T["secondarySource"]
    ) =>
        standard.index === source.index &&
        standard.isCC === source.isCC &&
        standard.isBipolar === source.isBipolar &&
        standard.isNegative === source.isNegative &&
        standard.curveType === source.curveType &&
        isSamePoints(getSourcePoints(standard), getPoints(source));
    const isStandard = (standard: Modulator, m: T) =>
        standard.destination === m.destination &&
        standard.transformAmount === m.transformAmount &&
        standard.transformType === m.transformType &&
        isSameSource(standard.primarySource, m.primarySource) &&
        isSameSource(standard.secondarySource, m.secondarySource);
    // The standard list writes no DMOD chunk and comes back whole
    if (isStandardList(defaults, isStandard)) {
        return [];
    }
    const isRestored = getRestoreRule(defaults);
    return defaults.filter(
        (m) =>
            isSFeModulator(m) &&
            (!isRestored(m) ||
                SPESSASYNTH_DEFAULT_MODULATORS.every(
                    (standard) => !isStandard(standard, m)
                ))
    );
}
