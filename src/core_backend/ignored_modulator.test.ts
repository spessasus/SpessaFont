import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    type GeneratorType,
    GeneratorTypes,
    Modulator,
    ModulatorSource,
    type ModulatorSourceIndex,
    type ModulatorTransformType
} from "spessasynth_core";
import { createTestSession } from "../test_utils/bank_fixture.ts";
import { hasNoEffect, isIgnoredModulator } from "./ignored_modulator.ts";

/**
 * A curve of its own counts as SFe data, unless core ignores the modulator.
 */
const CURVE = new CustomCurve(
    [
        { x: 0, y: 5 },
        { x: 16_384, y: 16_000 }
    ],
    "Test"
);

const createModulator = ({
    destination = GeneratorTypes.pan as GeneratorType,
    primary = new ModulatorSource(1, CURVE, true),
    secondary = new ModulatorSource(),
    transformType = 0
}) => {
    const modulator = new Modulator(primary, secondary, destination, 100, 0);
    // The types only know the valid ones
    modulator.transformType = transformType as ModulatorTransformType;
    return modulator;
};

const { bank } = createTestSession().document;

/**
 * Whether core ignores the modulator in a zone: an SF2 save then loses nothing with it.
 */
function isIgnoredInCore(modulator: Modulator, isPreset: boolean) {
    const element = (isPreset ? bank.presets : bank.instruments)[0];
    element.zones[0].setModulators([modulator]);
    return bank.getSF2Losses().modulators === 0;
}

describe.each([false, true])("isIgnoredModulator (preset: %s)", (isPreset) => {
    const expectSameAsCore = (modulators: Map<string, Modulator>) => {
        const ours = new Array<string>();
        const core = new Array<string>();
        for (const [name, modulator] of modulators) {
            if (isIgnoredModulator(modulator, isPreset)) {
                ours.push(name);
            }
            if (isIgnoredInCore(modulator, isPreset)) {
                core.push(name);
            }
        }
        expect(ours).toEqual(core);
        // Some are ignored and some are not, or the comparison would show nothing
        expect(ours.length).toBeGreaterThan(0);
        expect(ours.length).toBeLessThan(modulators.size);
    };

    it("knows core's destinations", () => {
        expectSameAsCore(
            new Map(
                Object.entries(GeneratorTypes).map(([name, destination]) => [
                    name,
                    createModulator({ destination })
                ])
            )
        );
    });

    it("knows core's sources", () => {
        const modulators = new Map<string, Modulator>();
        for (const isCC of [false, true]) {
            for (let index = 0; index < 128; index++) {
                const createSource = () =>
                    new ModulatorSource(
                        index as ModulatorSourceIndex,
                        CURVE,
                        isCC
                    );
                modulators
                    .set(
                        `primary ${isCC} ${index}`,
                        createModulator({ primary: createSource() })
                    )
                    .set(
                        `secondary ${isCC} ${index}`,
                        createModulator({ secondary: createSource() })
                    );
            }
        }
        expectSameAsCore(modulators);
    });

    it("knows core's transforms", () => {
        expectSameAsCore(
            new Map(
                [0, 1, 2, 3].map((transformType) => [
                    String(transformType),
                    createModulator({ transformType })
                ])
            )
        );
    });
});

describe("hasNoEffect", () => {
    it("adds the destinations an SF2 save keeps though nothing plays them", () => {
        for (const destination of [
            GeneratorTypes.overridingRootKey,
            GeneratorTypes.exclusiveClass,
            GeneratorTypes.sampleModes
        ]) {
            const modulator = createModulator({ destination });
            expect(hasNoEffect(modulator)).toBe(true);
            // Once core ignores them too, this set can go
            expect(isIgnoredInCore(modulator, false)).toBe(false);
        }
        expect(hasNoEffect(createModulator({}))).toBe(false);
    });
});
