import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    GeneratorTypes,
    MIDIControllers,
    Modulator,
    ModulatorSource,
    SoundBankLoader
} from "spessasynth_core";
import {
    createTestHost,
    createTestSession,
    expectMirrorUpToDate,
    expectRoundTrip,
    expectViewsUpToDate,
    getMirror,
    moveTestHost,
    publishSetUp,
    snapshotBank
} from "../test_utils/bank_fixture.ts";
import type { BankSession } from "../core_backend/bank_session.ts";
import { findCurve } from "../core_backend/find_curve.ts";
import { diffBankViews } from "../core_backend/view_diff.ts";
import { EditModulatorsAction } from "../generator_table/modulator_edit/edit_modulators_action.ts";
import { getObjectId } from "../utils/object_id.ts";
import { CreateCustomCurveAction } from "./create_custom_curve_action.ts";
import { DeleteCustomCurvesAction } from "./delete_custom_curves_action.ts";
import { EditCustomCurveAction } from "./edit_custom_curve_action.ts";

const POINTS = [
    { x: 0, y: 0 },
    { x: 16_384, y: 16_384 }
];
const EDITED_POINTS = [
    { x: 0, y: 16_384 },
    { x: 8192, y: 1000 },
    { x: 8192, y: 12_000 },
    { x: 16_384, y: 0 }
];

function curveModulator(curve: CustomCurve) {
    return new Modulator(
        new ModulatorSource(MIDIControllers.modulationWheel, curve, true),
        new ModulatorSource(),
        GeneratorTypes.fineTune,
        50,
        0
    );
}

/**
 * Adds a curve that two instruments, a preset and the default modulators use.
 */
function addSharedCurve(session: BankSession) {
    const { bank, instruments, presets } = session.document;
    const curve = new CustomCurve(POINTS, "Shared");
    bank.addCustomCurves(curve);
    instruments[0].globalZone.setModulators([curveModulator(curve)]);
    instruments[1].zones[1].setModulators([curveModulator(curve)]);
    presets[0].zones[0].setModulators([curveModulator(curve)]);
    bank.defaultModulators = [...bank.defaultModulators, curveModulator(curve)];
    publishSetUp(session);
    return curve;
}

function addUnusedCurves(session: BankSession, names: readonly string[]) {
    const curves = names.map((name) => new CustomCurve(POINTS, name));
    session.document.bank.addCustomCurves(...curves);
    publishSetUp(session);
    return curves;
}

/**
 * Checks that the file a save writes now has the editor's curves, each used by the same
 * modulators.
 */
function expectSavedFileUpToDate(session: BankSession) {
    const saved = SoundBankLoader.fromArrayBuffer(
        getMirror(session).bank.writeSFe()
    );
    const getCurveData = (bank: typeof saved) => {
        const { customCurves, defaultModulators, instruments, presets } =
            snapshotBank(bank);
        return {
            customCurves,
            defaultModulators,
            zoneModulators: [...instruments, ...presets].map((element) =>
                [element.globalZone, ...element.zones].map((z) => z.modulators)
            )
        };
    };
    expect(getCurveData(saved)).toEqual(getCurveData(session.document.bank));
}

/**
 * Checks that the views, the synthesizer's copy of the bank and the file it would write all
 * match the editor's bank.
 */
function expectAllUpToDate(session: BankSession) {
    expectViewsUpToDate(session);
    expectMirrorUpToDate(session);
    expectSavedFileUpToDate(session);
}

describe("an edit of a custom curve", () => {
    it("reaches every instrument, preset and default modulator that uses the curve", () => {
        const session = createTestSession();
        const curve = addSharedCurve(session);
        const [instrument] = session.document.instruments;
        const before = session.store.getSnapshot().views;

        expectRoundTrip(session, [
            new EditCustomCurveAction(
                curve,
                { points: EDITED_POINTS },
                instrument
            )
        ]);

        const { views } = session.store.getSnapshot();
        const id = getObjectId(curve);
        expect(findCurve(views.customCurves, id)?.points).toEqual(
            EDITED_POINTS
        );
        // Thousands of elements can use one curve, so their views must not be built again
        expect(views.instruments).toBe(before.instruments);
        expect(views.presets).toBe(before.presets);
        expectSavedFileUpToDate(session);
    });

    it("can be a new name only, which leaves the points alone", () => {
        const session = createTestSession();
        const curve = addSharedCurve(session);

        const { after } = expectRoundTrip(session, [
            new EditCustomCurveAction(curve, { name: "Renamed" }, "info")
        ]);

        expect(after.customCurves.at(-1)).toEqual({
            name: "Renamed",
            points: POINTS
        });
        expectSavedFileUpToDate(session);
    });

    it("shows the element it was made from on undo, not the first one that uses the curve", () => {
        const session = createTestSession();
        const curve = addSharedCurve(session);
        const [, shown] = session.document.instruments;

        const { undoFocus, redoFocus } = expectRoundTrip(session, [
            new EditCustomCurveAction(curve, { points: EDITED_POINTS }, shown)
        ]);

        expect(undoFocus).toBe(shown);
        expect(redoFocus).toBe(shown);
    });

    it("sends only that curve to the synthesizer's copy of the bank", () => {
        const session = createTestSession();
        const curve = addSharedCurve(session);
        addUnusedCurves(session, ["Other", "Another"]);
        const before = session.store.getSnapshot().views;

        session.history.do([
            new EditCustomCurveAction(curve, { points: EDITED_POINTS }, "info")
        ]);

        const { views } = session.store.getSnapshot();
        const { changed, order } = diffBankViews(before, views).customCurves;
        expect(changed.map((c) => c.name)).toEqual(["Shared"]);
        expect(order).toBeUndefined();
    });

    it("changes nothing when the new points are invalid", () => {
        const session = createTestSession();
        const curve = addSharedCurve(session);
        const before = snapshotBank(session.document.bank);

        expect(() =>
            session.history.do([
                new EditCustomCurveAction(
                    curve,
                    { name: "Broken", points: POINTS.toReversed() },
                    "info"
                )
            ])
        ).toThrow();

        expect(snapshotBank(session.document.bank)).toEqual(before);
        expect(session.history.canUndo).toBe(false);
        expectAllUpToDate(session);
    });

    it("comes back with a redo after the modulator that brought the curve was undone too", () => {
        const session = createTestSession();
        const { bank, instruments } = session.document;
        const [{ globalZone }] = instruments;
        const drawn = curveModulator(new CustomCurve(POINTS, "Drawn"));
        session.history.do([
            new EditModulatorsAction(instruments[0], globalZone, [drawn])
        ]);
        // The bank adds a copy of its own
        const [curve] = bank.customCurves.slice(-1);
        session.history.do([
            new EditCustomCurveAction(
                curve,
                { name: "Edited", points: EDITED_POINTS },
                instruments[0]
            )
        ]);

        session.history.undo();
        session.history.undo();
        expect(bank.customCurves).not.toContain(curve);
        expectAllUpToDate(session);
        session.history.redo();
        session.history.redo();

        expect(globalZone.modulators[0].primarySource.curve).toBe(curve);
        expect(bank.customCurves).toContain(curve);
        expect(curve.name).toBe("Edited");
        expect(curve.points).toEqual(EDITED_POINTS);
        expectAllUpToDate(session);
    });
});

describe("a new custom curve", () => {
    it("is saved with an edit made right after", () => {
        const session = createTestSession();
        const curve = new CustomCurve(POINTS, "New");
        expectRoundTrip(session, [new CreateCustomCurveAction(curve)]);

        const { after } = expectRoundTrip(session, [
            new EditCustomCurveAction(curve, { points: EDITED_POINTS }, "info")
        ]);

        expect(after.customCurves.at(-1)).toEqual({
            name: "New",
            points: EDITED_POINTS
        });
        expectSavedFileUpToDate(session);
    });
});

describe("deleting custom curves", () => {
    it("puts curves from the middle of the list back in the same places on undo", () => {
        const session = createTestSession();
        const { bank } = session.document;
        const [, second, , fourth] = addUnusedCurves(session, [
            "First",
            "Second",
            "Third",
            "Fourth",
            "Fifth"
        ]);
        const before = [...bank.customCurves];

        const { after } = expectRoundTrip(session, [
            new DeleteCustomCurvesAction([fourth, second])
        ]);

        expect(after.customCurves.slice(-3).map((c) => c?.name)).toEqual([
            "First",
            "Third",
            "Fifth"
        ]);
        expectSavedFileUpToDate(session);
        session.history.undo();
        expect(bank.customCurves).toEqual(before);
        expectSavedFileUpToDate(session);
    });

    it("sends no curve again, and only the deleted ones on undo", () => {
        const session = createTestSession();
        const [, second] = addUnusedCurves(session, [
            "First",
            "Second",
            "Third"
        ]);
        const before = session.store.getSnapshot().views;

        session.history.do([new DeleteCustomCurvesAction([second])]);
        const deleted = session.store.getSnapshot().views;
        session.history.undo();
        const restored = session.store.getSnapshot().views;

        expect(diffBankViews(before, deleted).customCurves.changed).toEqual([]);
        expect(
            diffBankViews(deleted, restored).customCurves.changed.map(
                (c) => c.name
            )
        ).toEqual(["Second"]);
    });

    it("gives an edited curve back with its edit, and the next undo takes the edit back", () => {
        const session = createTestSession();
        const [curve] = addUnusedCurves(session, ["Edited", "Last"]);
        const { bank } = session.document;
        const before = snapshotBank(bank);
        session.history.do([
            new EditCustomCurveAction(curve, { points: EDITED_POINTS }, "info")
        ]);
        session.history.do([new DeleteCustomCurvesAction([curve])]);
        expectAllUpToDate(session);

        session.history.undo();
        expect(bank.customCurves.at(-2)?.points).toEqual(EDITED_POINTS);
        expectAllUpToDate(session);

        session.history.undo();
        expect(snapshotBank(bank)).toEqual(before);
        expectAllUpToDate(session);
    });
});

describe("custom curves after the synthesizer moved to another thread", () => {
    it("keep an edit, which can still be undone", async () => {
        const host = createTestHost();
        const session = createTestSession(host);
        const curve = addSharedCurve(session);
        session.history.do([
            new EditCustomCurveAction(
                curve,
                { name: "Edited", points: EDITED_POINTS },
                "info"
            )
        ]);

        await moveTestHost(host);

        expectAllUpToDate(session);
        session.history.undo();
        expectAllUpToDate(session);
    });

    it("come back when the delete of a curve and of its last modulator are undone", async () => {
        const host = createTestHost();
        const session = createTestSession(host);
        const { bank, instruments } = session.document;
        const [instrument] = instruments;
        const [curve] = addUnusedCurves(session, ["Deleted", "Last"]);
        instrument.globalZone.setModulators([curveModulator(curve)]);
        publishSetUp(session);
        const before = snapshotBank(bank);
        session.history.do([
            new EditModulatorsAction(instrument, instrument.globalZone, [])
        ]);
        session.history.do([new DeleteCustomCurvesAction([curve])]);

        await moveTestHost(host);

        expectAllUpToDate(session);
        session.history.undo();
        expectAllUpToDate(session);
        session.history.undo();
        expect(snapshotBank(bank)).toEqual(before);
        expectAllUpToDate(session);
    });
});
