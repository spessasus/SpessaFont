import { describe, expect, it } from "vitest";
import {
    type GeneratorType,
    GeneratorTypes,
    type MIDIController,
    Modulator,
    ModulatorCurveTypes,
    ModulatorSource,
    SoundBankLoader
} from "spessasynth_core";
import { createTestSession, getMirror } from "../test_utils/bank_fixture.ts";
import { isIgnoredModulator } from "./ignored_modulator.ts";

const createModulator = (
    controller: MIDIController,
    destination: GeneratorType
) =>
    new Modulator(
        new ModulatorSource(controller, ModulatorCurveTypes.linear, true),
        new ModulatorSource(),
        destination,
        100,
        0
    );

/**
 * The modulators an SF2 file keeps in a zone.
 */
function saveInZone(modulators: Modulator[], isPreset: boolean) {
    // The mirror has the sample data, so it is what gets written
    const { bank } = getMirror(createTestSession());
    const pickZone = ({ presets, instruments }: typeof bank) =>
        (isPreset ? presets : instruments)[0].zones[0];
    pickZone(bank).setModulators(modulators);
    return pickZone(SoundBankLoader.fromArrayBuffer(bank.writeSF2()))
        .modulators;
}

describe("isIgnoredModulator", () => {
    it.each([false, true])(
        "knows the destinations an SF2 save leaves out (preset zone: %s)",
        (isPreset) => {
            const modulators = Object.values(GeneratorTypes)
                // An SF2 file has no generators above these
                .filter((destination) => destination < 60)
                .map((destination) => createModulator(20, destination));
            const saved = saveInZone(modulators, isPreset);
            expect(saved.map((m) => m.destination)).toEqual(
                modulators
                    .filter((m) => !isIgnoredModulator(m, isPreset))
                    .map((m) => m.destination)
            );
        }
    );

    it("knows the controllers an SF2 save leaves out", () => {
        const modulators = Array.from({ length: 128 }, (_, cc) =>
            createModulator(cc as MIDIController, GeneratorTypes.pan)
        );
        const saved = saveInZone(modulators, false);
        expect(saved.map((m) => m.primarySource.index)).toEqual(
            modulators
                .filter((m) => !isIgnoredModulator(m))
                .map((m) => m.primarySource.index)
        );
    });
});
