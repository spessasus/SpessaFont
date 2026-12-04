import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    GeneratorTypes,
    MIDIControllers,
    Modulator,
    ModulatorSource,
    SPESSASYNTH_DEFAULT_MODULATORS
} from "spessasynth_core";
import {
    createTestSession,
    expectRoundTrip,
    publishSetUp
} from "../test_utils/bank_fixture.ts";
import type { BankSession } from "../core_backend/bank_session.ts";
import { EditModulatorsAction } from "../generator_table/modulator_edit/edit_modulators_action.ts";
import { getObjectId } from "../utils/object_id.ts";
import { EditCustomCurveAction } from "./edit_custom_curve_action.ts";
import { countCurveUses, findReplacedCurves } from "./curve_uses.ts";
import { DeleteCustomCurvesAction } from "./delete_custom_curves_action.ts";
import { hasSFeOnlyData } from "../core_backend/sfe_data.ts";
import { SetDefaultModulatorsAction } from "../info_view/default_modulators/set_default_modulators_action.ts";

const POINTS = [
    { x: 0, y: 0 },
    { x: 16_384, y: 16_384 }
];

function curveModulator(primary: CustomCurve, secondary?: CustomCurve) {
    return new Modulator(
        new ModulatorSource(MIDIControllers.modulationWheel, primary, true),
        new ModulatorSource(MIDIControllers.breathController, secondary, true),
        GeneratorTypes.fineTune,
        50,
        0
    );
}

function addCurves(session: BankSession, names: readonly string[]) {
    const curves = names.map((name) => new CustomCurve(POINTS, name));
    session.document.bank.addCustomCurves(...curves);
    publishSetUp(session);
    return curves;
}

function getCount(session: BankSession, curve: CustomCurve) {
    const uses = countCurveUses(session.store.getSnapshot().views);
    return uses.get(getObjectId(curve)) ?? 0;
}

describe("countCurveUses", () => {
    it("counts the modulators of instruments, presets and the default list", () => {
        const session = createTestSession();
        const [curve] = addCurves(session, ["Shared"]);
        const { bank, instruments, presets } = session.document;
        expect(getCount(session, curve)).toBe(0);

        instruments[0].globalZone.setModulators([curveModulator(curve)]);
        instruments[0].zones[1].setModulators([
            curveModulator(curve),
            curveModulator(curve)
        ]);
        presets[0].zones[0].setModulators([curveModulator(curve)]);
        bank.defaultModulators = [
            ...bank.defaultModulators,
            curveModulator(curve)
        ];
        publishSetUp(session);

        expect(getCount(session, curve)).toBe(5);
    });

    it("counts a modulator once when both of its sources use the curve", () => {
        const session = createTestSession();
        const [curve, other] = addCurves(session, ["Both", "Other"]);
        const [instrument] = session.document.instruments;

        instrument.globalZone.setModulators([
            curveModulator(curve, curve),
            curveModulator(other, curve)
        ]);
        publishSetUp(session);

        expect(getCount(session, curve)).toBe(2);
        expect(getCount(session, other)).toBe(1);
    });

    it("follows an edit of one instrument and keeps the count of the others", () => {
        const session = createTestSession();
        const [curve, other] = addCurves(session, ["Moved", "Other"]);
        const [first, second] = session.document.instruments;
        first.globalZone.setModulators([curveModulator(curve)]);
        second.globalZone.setModulators([curveModulator(curve)]);
        publishSetUp(session);
        expect(getCount(session, curve)).toBe(2);

        session.history.do([
            new EditModulatorsAction(first, first.globalZone, [
                curveModulator(other)
            ])
        ]);

        expect(getCount(session, curve)).toBe(1);
        expect(getCount(session, other)).toBe(1);
        session.history.undo();
        expect(getCount(session, curve)).toBe(2);
        expect(getCount(session, other)).toBe(0);
    });

    it("stays the same when the curve itself is edited", () => {
        const session = createTestSession();
        const [curve] = addCurves(session, ["Edited"]);
        const [instrument] = session.document.instruments;
        instrument.globalZone.setModulators([curveModulator(curve)]);
        publishSetUp(session);

        session.history.do([
            new EditCustomCurveAction(curve, { name: "Renamed" }, instrument)
        ]);

        expect(getCount(session, curve)).toBe(1);
    });
});

/**
 * Edits the curves of two default modulators. An instrument uses the second one too.
 */
function editDefaults() {
    const session = createTestSession();
    const { bank, instruments } = session.document;
    const [edited, shared] = bank.customCurves;
    instruments[0].globalZone.setModulators([curveModulator(shared)]);
    publishSetUp(session);
    session.history.do(
        [edited, shared].map(
            (c) => new EditCustomCurveAction(c, { points: POINTS }, "info")
        )
    );
    const standard = SPESSASYNTH_DEFAULT_MODULATORS.map((m) =>
        Modulator.copyFrom(m)
    );
    const find = (after: readonly Modulator[]) =>
        findReplacedCurves(
            bank.defaultModulators,
            after,
            session.store.getSnapshot().views
        );
    return { session, bank, edited, shared, standard, find };
}

describe("findReplacedCurves", () => {
    it("finds the edited curves that only the old default modulators use", () => {
        const { bank, edited, standard, find } = editDefaults();
        expect(find(standard)).toEqual([edited]);
        expect(find(bank.defaultModulators)).toEqual([]);
    });

    it("leaves a curve alone that was made by hand", () => {
        const { session, bank, standard, edited } = editDefaults();
        const [own] = addCurves(session, ["My velocity"]);
        const before = [...bank.defaultModulators, curveModulator(own)];
        const { views } = session.store.getSnapshot();
        expect(findReplacedCurves(before, standard, views)).toEqual([edited]);
    });

    it("leaves no SFe data behind when the default modulators are reset", () => {
        const { session, bank, edited, shared, standard, find } =
            editDefaults();
        session.document.instruments[0].globalZone.setModulators([]);
        publishSetUp(session);
        expect(hasSFeOnlyData(bank)).toBe(true);
        expectRoundTrip(session, [
            new DeleteCustomCurvesAction(find(standard)),
            new SetDefaultModulatorsAction(bank.defaultModulators, standard)
        ]);
        expect(hasSFeOnlyData(bank)).toBe(false);
        expect(bank.customCurves).not.toContain(edited);
        expect(bank.customCurves).not.toContain(shared);
        expect(session.history.state.undoLabel).toBe("editDefaultModulators");
        session.history.undo();
        expect(bank.customCurves).toContain(edited);
    });
});
