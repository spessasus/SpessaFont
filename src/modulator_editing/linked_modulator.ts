import {
    type GeneratorType,
    GeneratorTypes,
    ModulatorControllerSources
} from "spessasynth_core";

/*
 * SFe 4.0 reserves the SF2.04 linked modulators and ignores them (section 7.4). spessasynth_core
 * loads the sending modulator with an invalid destination (-1), like one with a reserved controller
 * as a source (CC 33 to 63), so the link is gone after a save. The editor names both ends as not
 * supported and the bank check lists them (`isIgnoredModulator`).
 */

export function isLinkSource(source: {
    readonly isCC: boolean;
    readonly index: number;
}) {
    return !source.isCC && source.index === ModulatorControllerSources.link;
}

export function isLinkDestination(destination: GeneratorType) {
    return destination === GeneratorTypes.invalid;
}
