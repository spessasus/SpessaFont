import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    type GeneratorType,
    GeneratorTypes,
    Modulator,
    ModulatorSource,
    SampleTypes
} from "spessasynth_core";
import {
    createTestSession,
    publishSetUp
} from "../../test_utils/bank_fixture.ts";
import { getObjectId } from "../../utils/object_id.ts";
import { createRemoveUnusedActions } from "../../core_backend/bank_maintenance.ts";
import { checkBank, getFixedLoop } from "./check_bank.ts";
import { AddCustomCurvesAction } from "../../core_backend/add_custom_curves_action.ts";
import { SetBankFormatAction } from "../../core_backend/set_bank_format_action.ts";
import { EditCustomCurveAction } from "../../curve_editor/edit_custom_curve_action.ts";
import { STRAIGHT_LINE } from "../../curve_editor/curve_points.ts";

function check(session: ReturnType<typeof createTestSession>) {
    publishSetUp(session);
    const { views, format } = session.store.getSnapshot();
    return checkBank(views, format);
}

function modWheelSource() {
    const source = new ModulatorSource();
    source.index = 1;
    source.isCC = true;
    return source;
}

function kindsOf(session: ReturnType<typeof createTestSession>) {
    return check(session).map((issue) => issue.kind);
}

function createFrom(cc: 1 | 40, destination: GeneratorType) {
    const source = modWheelSource();
    source.index = cc;
    return new Modulator(source, new ModulatorSource(), destination, 100, 0);
}

describe("checkBank", () => {
    it("finds the presets that share a patch in the test bank, and nothing else", () => {
        const session = createTestSession();
        const issues = check(session);

        expect(issues).toEqual([
            {
                kind: "duplicatePatch",
                presetIds: session.document.presets.map((p) => getObjectId(p)),
                patch: "0:0:0"
            }
        ]);
    });

    it("finds long names, loops past the end and lone stereo halves", () => {
        const session = createTestSession();
        const [left, right] = session.document.samples;
        left.name = "A very long sample name";
        session.document.presets[0].name = "x".repeat(41);
        left.loopEnd = left.sampleLength + 10;
        // A one-sided link, as a broken file can have
        left.setLinkedSample(right, SampleTypes.leftSample);
        right.linkedSample = undefined;
        right.sampleType = SampleTypes.monoSample;

        const kinds = check(session).map((issue) => issue.kind);

        expect(kinds).toEqual(
            expect.arrayContaining([
                "longName",
                "cutName",
                "loopOutside",
                "stereoMismatch"
            ])
        );
    });

    it("finds unused and empty elements, and zones that repeat another", () => {
        const session = createTestSession();
        const [instrument, other] = session.document.instruments;
        // The second preset uses the second instrument, removing it leaves that one unused
        const [, preset] = session.document.presets;
        preset.zones[0].instrument = instrument;
        instrument.zones.push(...instrument.zones);
        other.zones.length = 0;

        const issues = check(session);
        const kinds = issues.map((issue) => issue.kind);

        expect(kinds).toContain("unusedInstrument");
        expect(kinds).toContain("emptyElement");
        expect(kinds).toContain("duplicateZone");
    });

    it("lists the samples remove unused removes, keeping a used stereo half's partner", () => {
        const session = createTestSession();
        const [left, right] = session.document.samples;
        const [instrument, other] = session.document.instruments;
        const [, preset] = session.document.presets;
        left.setLinkedSample(right, SampleTypes.leftSample);
        preset.zones[0].instrument = instrument;
        other.deleteZone(0, true);

        const issues = check(session);
        const removed = createRemoveUnusedActions(session);

        expect(
            issues.filter((i) => i.kind === "unusedInstrument")
        ).toHaveLength(removed.instrumentCount);
        expect(issues.filter((i) => i.kind === "unusedSample")).toHaveLength(
            removed.sampleCount
        );
        expect(removed.sampleCount).toBe(0);
    });

    it("does not report zones that differ in their modulators, and ignores generator order", () => {
        const session = createTestSession();
        const [instrument] = session.document.instruments;
        const zone = instrument.zones[0];
        zone.setGenerator(GeneratorTypes.fineTune, 5, false);
        zone.setGenerator(GeneratorTypes.pan, 10, false);
        const copy = instrument.createZone(zone.sample);
        copy.keyRange = { ...zone.keyRange };
        copy.velRange = { ...zone.velRange };
        for (const g of zone.generators.toReversed()) {
            copy.setGenerator(g.type, g.value, false);
        }
        expect(kindsOf(session)).toContain("duplicateZone");

        // Mod wheel to pitch makes the copy play differently
        copy.setModulators([
            new Modulator(
                modWheelSource(),
                new ModulatorSource(),
                GeneratorTypes.fineTune,
                50,
                0
            )
        ]);
        expect(kindsOf(session)).not.toContain("duplicateZone");
    });

    it("finds what a save warns about: lost bank numbers, SFe data, ignored modulators", () => {
        const session = createTestSession();
        const [preset] = session.document.presets;
        preset.bankMSB = 1;
        preset.bankLSB = 2;
        const [instrument] = session.document.instruments;
        // An SFe generator, above the SF2 ones
        instrument.zones[0].setGenerator(
            GeneratorTypes.modLfoStartPhase,
            100,
            false
        );
        // A linked pair as core loads it: the sender has no destination
        instrument.zones[0].setModulators([
            new Modulator(
                modWheelSource(),
                new ModulatorSource(),
                GeneratorTypes.invalid,
                1000,
                0
            )
        ]);
        expect(kindsOf(session)).toEqual(
            expect.arrayContaining([
                "bankNumberLost",
                "sfeOnlyData",
                "ignoredModulator"
            ])
        );
    });

    it("finds the modulators core ignores", () => {
        const session = createTestSession();
        const [zone] = session.document.instruments[0].zones;
        const [presetZone] = session.document.presets[0].zones;
        const { pan, startAddrsOffset } = GeneratorTypes;
        zone.setModulators([
            createFrom(1, pan),
            createFrom(1, startAddrsOffset)
        ]);
        presetZone.setModulators([createFrom(1, pan)]);
        expect(kindsOf(session)).not.toContain("ignoredModulator");
        // A preset cannot move the sample's start
        presetZone.setModulators([createFrom(1, startAddrsOffset)]);
        expect(check(session)).toContainEqual({
            kind: "ignoredModulator",
            target: {
                kind: "preset",
                id: getObjectId(session.document.presets[0])
            }
        });
        presetZone.setModulators([]);
        // The low byte of a controller is no source of its own
        zone.setModulators([createFrom(40, pan)]);
        expect(kindsOf(session)).toContain("ignoredModulator");
    });

    it("finds modulators nothing plays, and ignored default ones", () => {
        const session = createTestSession();
        const { bank, instruments } = session.document;
        instruments[0].zones[0].setModulators([
            createFrom(1, GeneratorTypes.sampleModes)
        ]);
        expect(kindsOf(session)).toContain("ignoredModulator");
        expect(kindsOf(session)).not.toContain("ignoredDefaultModulators");
        bank.defaultModulators = [
            ...bank.defaultModulators,
            createFrom(40, GeneratorTypes.pan)
        ];
        expect(kindsOf(session)).toContain("ignoredDefaultModulators");
    });

    it("does not count an ignored modulator as SFe data", () => {
        const session = createTestSession();
        const { presets, instruments } = session.document;
        const { filterType } = GeneratorTypes;
        presets[0].zones[0].setModulators([createFrom(1, filterType)]);
        expect(session.document.bank.getSF2Losses().modulators).toBe(0);
        expect(kindsOf(session)).toContain("ignoredModulator");
        expect(kindsOf(session)).not.toContain("sfeOnlyData");
        instruments[0].zones[0].setModulators([createFrom(1, filterType)]);
        expect(kindsOf(session)).toContain("sfeOnlyData");
    });

    it("reports an edited curve of a default modulator in SF2 mode", () => {
        const session = createTestSession();
        expect(kindsOf(session)).not.toContain("sfeDefaultModulators");
        const [curve] = session.document.bank.customCurves;
        session.history.do([
            new EditCustomCurveAction(curve, { points: STRAIGHT_LINE }, "info")
        ]);
        expect(kindsOf(session)).toContain("sfeDefaultModulators");
    });

    it("reports the unused custom curves, which only SFe saves keep", () => {
        const session = createTestSession();
        const curve = new CustomCurve(STRAIGHT_LINE, "Głośność");
        session.history.do([new AddCustomCurvesAction([curve])]);
        expect(check(session)).toContainEqual({ kind: "unusedCurves" });
        session.history.do([new SetBankFormatAction("sf2", "sfe")]);
        expect(kindsOf(session)).not.toContain("unusedCurves");
    });

    it("does not report what SFe keeps in SFe mode", () => {
        const session = createTestSession();
        const [preset] = session.document.presets;
        preset.bankMSB = 1;
        preset.bankLSB = 2;
        preset.name = "A preset name over twenty";
        session.document.samples[1].name = "x".repeat(41);
        const [instrument] = session.document.instruments;
        instrument.zones[0].setGenerator(
            GeneratorTypes.modLfoStartPhase,
            100,
            false
        );
        const defaultModulator = Modulator.copyFrom(
            session.document.bank.defaultModulators[0]
        );
        defaultModulator.destination = GeneratorTypes.gain;
        session.document.bank.defaultModulators = [defaultModulator];
        expect(kindsOf(session)).toEqual(
            expect.arrayContaining([
                "bankNumberLost",
                "longName",
                "sfeOnlyData",
                "sfeDefaultModulators"
            ])
        );

        session.history.do([new SetBankFormatAction("sf2", "sfe")]);

        const kinds = kindsOf(session);
        for (const kind of [
            "bankNumberLost",
            "longName",
            "sfeOnlyData",
            "sfeDefaultModulators"
        ]) {
            expect(kinds).not.toContain(kind);
        }
        // SFe cuts names at 40 bytes too
        expect(kinds).toContain("cutName");
    });
});

describe("the length of names", () => {
    it.each([
        // One byte each in SF2, two in SFe
        ["é".repeat(20), undefined, undefined],
        ["é".repeat(21), "longName", "cutName"],
        ["é".repeat(41), "cutName", "cutName"],
        // Two bytes each in both
        ["ż".repeat(10), undefined, undefined],
        ["ż".repeat(11), "longName", undefined],
        ["ż".repeat(21), "cutName", "cutName"],
        // Three bytes each
        ["琴".repeat(13), "longName", undefined],
        ["琴".repeat(14), "cutName", "cutName"]
    ])("is counted in bytes: %s", (name, inSF2, inSFe) => {
        const session = createTestSession();
        session.document.presets[0].name = name;
        const findNameIssue = () =>
            kindsOf(session).find((k) => k === "longName" || k === "cutName");
        expect(findNameIssue()).toBe(inSF2);
        session.history.do([new SetBankFormatAction("sf2", "sfe")]);
        expect(findNameIssue()).toBe(inSFe);
    });
});

describe("getFixedLoop", () => {
    it("turns a reversed loop around", () => {
        expect(getFixedLoop(96, 32, 128)).toEqual({ start: 32, end: 96 });
    });

    it("keeps the end inside the sample", () => {
        expect(getFixedLoop(10, 200, 128)).toEqual({ start: 10, end: 128 });
    });

    it("loops the whole sample when the loop lay past the end", () => {
        expect(getFixedLoop(150, 200, 128)).toEqual({ start: 0, end: 128 });
    });
});
