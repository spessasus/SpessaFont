// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen
} from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import {
    type BasicZone,
    CustomCurve,
    GeneratorTypes,
    MIDIControllers,
    Modulator,
    type ModulatorCurveType,
    ModulatorCurveTypes,
    ModulatorSource
} from "spessasynth_core";
import { BankEditorContext } from "../bank_editor/bank_editor_context.ts";
import { ClipboardContext } from "../clipboard/clipboard_context.ts";
import type { BankSession } from "../core_backend/bank_session.ts";
import { ClipboardManager } from "../core_backend/clipboard_manager.ts";
import { SetBankFormatAction } from "../core_backend/set_bank_format_action.ts";
import { DialogsContext } from "../dialogs/dialogs_context.ts";
import { EditModulatorsAction } from "../generator_table/modulator_edit/edit_modulators_action.ts";
import { ModulatorEditor } from "../generator_table/modulator_edit/modulator_editor.tsx";
import { useInstrumentView } from "../hooks/use_instrument_view.ts";
import { LayoutContext } from "../layout/layout_context.ts";
import { LocaleList } from "../locale/locale_list.ts";
import {
    createTestSession,
    expectMirrorUpToDate,
    expectViewsUpToDate,
    publishSetUp
} from "../test_utils/bank_fixture.ts";
import { getObjectId } from "../utils/object_id.ts";
import { TranslatedOptionsContext } from "../utils/translated_options/translated_options_context.ts";
import {
    CURVE_CENTER,
    CURVE_RANGE,
    getCurveY,
    inputToX,
    STRAIGHT_LINE
} from "./curve_points.ts";

const i18n = i18next.createInstance();
await i18n.init({ resources: LocaleList, lng: "en", fallbackLng: "en" });

const MIDI_XS = Array.from({ length: 128 }, (_, i) => inputToX(i));
const USE_COPY = { name: "Use a copy here" };

interface ZoneModulatorsProps {
    session: BankSession;
    isStereo: boolean;
}

/**
 * The modulators of the first instrument's first zone, or of its first two as a stereo pair.
 */
function ZoneModulators({ session, isStereo }: ZoneModulatorsProps) {
    const [instrument] = session.document.instruments;
    const view = useInstrumentView(session.store, getObjectId(instrument));
    if (!view) {
        return null;
    }
    const [zone, partner] = view.zones;
    return (
        <ModulatorEditor
            name="Zone"
            column={{
                zone,
                linkedZone: isStereo ? partner : undefined,
                colSpan: 1,
                isStereo,
                name: "Zone",
                sample: undefined,
                linkedSample: undefined
            }}
            onClose={() => undefined}
            element={instrument}
            defaultModulators={[]}
        />
    );
}

/**
 * An SFe bank with the edited zone, the next one and a zone of another instrument.
 */
function createSession() {
    const session = createTestSession();
    session.history.do([new SetBankFormatAction("sf2", "sfe")]);
    const { bank, instruments } = session.document;
    const [[zone, partner], [other]] = instruments.map((i) => i.zones);
    return { session, bank, zone, partner, other };
}

function addCurve(session: BankSession, name: string) {
    const curve = new CustomCurve(STRAIGHT_LINE, name);
    session.document.bank.addCustomCurves([curve]);
    return curve;
}

function createModulator(
    curve: CustomCurve | ModulatorCurveType,
    isNegative = false
) {
    return new Modulator(
        new ModulatorSource(
            MIDIControllers.modulationWheel,
            curve,
            true,
            false,
            isNegative
        ),
        new ModulatorSource(),
        GeneratorTypes.fineTune,
        50,
        0
    );
}

const getSource = (zone: BasicZone) => zone.modulators[0].primarySource;

function getCustomCurve(zone: BasicZone) {
    const { curve } = getSource(zone);
    if (!(curve instanceof CustomCurve)) {
        throw new TypeError("The modulator has a standard curve.");
    }
    return curve;
}

/**
 * Shows the zone's modulators and opens the curve editor for the first one.
 */
function openEditor(session: BankSession, isStereo = false) {
    publishSetUp(session);
    render(
        <I18nextProvider i18n={i18n}>
            <LayoutContext value="desktop">
                <BankEditorContext
                    value={{
                        session,
                        apply: (actions, mergeKey) =>
                            session.history.do(actions, mergeKey),
                        setView: () => undefined,
                        playSample: () => undefined
                    }}
                >
                    <DialogsContext
                        value={{
                            pickElement: () => Promise.resolve(undefined),
                            askNumber: () => Promise.resolve(undefined),
                            openDialog: () => Promise.resolve(undefined)
                        }}
                    >
                        <ClipboardContext value={new ClipboardManager()}>
                            <TranslatedOptionsContext
                                value={{ controllers: [], destinations: [] }}
                            >
                                <ZoneModulators
                                    session={session}
                                    isStereo={isStereo}
                                />
                            </TranslatedOptionsContext>
                        </ClipboardContext>
                    </DialogsContext>
                </BankEditorContext>
            </LayoutContext>
        </I18nextProvider>
    );
    const [firstPicker] = screen.getAllByRole("button", {
        name: /^Primary source curve/
    });
    // A click of the browser does that too
    firstPicker.focus();
    fireEvent.click(firstPicker);
    fireEvent.click(screen.getByRole("button", { name: "Edit this curve…" }));
    expect(screen.queryByRole("application")).not.toBeNull();
}

/**
 * Opens the curve editor for a modulator that an undo takes away.
 */
function openNewModulator() {
    const { session, zone } = createSession();
    const [instrument] = session.document.instruments;
    session.history.do([
        new EditModulatorsAction(instrument, zone, [
            createModulator(ModulatorCurveTypes.linear)
        ])
    ]);
    openEditor(session);
    return { session, zone };
}

/**
 * The points of the line in the graph.
 */
function getDrawnPoints() {
    const line = document.querySelector(".curve_graph_line");
    const places = line?.getAttribute("points")?.split(" ") ?? [];
    return places.map((place) => {
        const [x, y] = place.split(",").map(Number);
        return { x, y: CURVE_RANGE - y };
    });
}

/**
 * Selects the graph's first point and types 50% as its output.
 */
function moveFirstPoint() {
    fireEvent.keyDown(screen.getByRole("application"), { key: "PageDown" });
    const output = screen.getByRole("textbox", { name: "Output" });
    fireEvent.change(output, { target: { value: "50%" } });
    fireEvent.blur(output);
}

/**
 * Checks that the modulator gets the output the graph shows for every MIDI value.
 */
function expectToSoundAsDrawn(zone: BasicZone) {
    const { isNegative } = getSource(zone);
    const { points } = getCustomCurve(zone);
    const drawn = getDrawnPoints();
    expect(
        MIDI_XS.map((x) => getCurveY(points, isNegative ? CURVE_RANGE - x : x))
    ).toEqual(MIDI_XS.map((x) => getCurveY(drawn, x)));
}

function expectAllUpToDate(session: BankSession) {
    expectViewsUpToDate(session);
    expectMirrorUpToDate(session);
}

describe("SourceCurveEditor", () => {
    afterEach(cleanup);

    it.each([false, true])(
        "makes a custom curve from a standard one with the first edit (negative: %s)",
        (isNegative) => {
            const { session, bank, zone } = createSession();
            addCurve(session, "New curve");
            zone.setModulators([
                createModulator(ModulatorCurveTypes.concave, isNegative)
            ]);
            const curveCount = bank.customCurves.length;
            openEditor(session);
            const before = getDrawnPoints();
            expect(bank.customCurves).toHaveLength(curveCount);

            moveFirstPoint();

            const curve = getCustomCurve(zone);
            expect(curve.name).toBe("New curve-1");
            expect(bank.customCurves).toContain(curve);
            // The rest of the line stays where it was
            expect(getDrawnPoints()).toEqual(
                before.with(0, { x: 0, y: CURVE_CENTER })
            );
            expectToSoundAsDrawn(zone);
            expectAllUpToDate(session);

            act(() => {
                session.history.undo();
            });
            expect(getSource(zone).curveType).toBe(ModulatorCurveTypes.concave);
            expect(getSource(zone).isNegative).toBe(isNegative);
            expect(bank.customCurves).toHaveLength(curveCount);
            expect(getDrawnPoints()).toEqual(before);
        }
    );

    it("edits the custom curve of a negative source the way it is drawn", () => {
        const { session, zone } = createSession();
        zone.setModulators([createModulator(addCurve(session, "Mine"), true)]);
        openEditor(session);

        moveFirstPoint();

        expect(getDrawnPoints()).toEqual([
            { x: 0, y: CURVE_CENTER },
            { x: CURVE_RANGE, y: 0 }
        ]);
        expect(getSource(zone).isNegative).toBe(true);
        expectToSoundAsDrawn(zone);
    });

    it("changes a shared curve for every modulator that uses it, until an undo", () => {
        const { session, zone, other } = createSession();
        const shared = addCurve(session, "Shared");
        zone.setModulators([createModulator(shared)]);
        other.setModulators([createModulator(shared)]);
        openEditor(session);
        expect(screen.queryByText("Used by 2 modulators")).not.toBeNull();

        moveFirstPoint();

        for (const user of [zone, other]) {
            expect(getCustomCurve(user).points).toEqual([
                { x: 0, y: CURVE_CENTER },
                { x: CURVE_RANGE, y: CURVE_RANGE }
            ]);
        }
        expectAllUpToDate(session);

        act(() => {
            session.history.undo();
        });
        expect(getCustomCurve(other).points).toEqual(STRAIGHT_LINE);
        expect(getDrawnPoints()).toEqual(STRAIGHT_LINE);
        expectAllUpToDate(session);
    });

    it("offers a copy when both sources of the modulator use the curve", () => {
        const { session, zone } = createSession();
        const curve = addCurve(session, "Shared");
        zone.setModulators([
            new Modulator(
                new ModulatorSource(MIDIControllers.modulationWheel, curve),
                new ModulatorSource(MIDIControllers.breathController, curve),
                GeneratorTypes.fineTune,
                50,
                0
            )
        ]);
        openEditor(session);
        fireEvent.click(screen.getByRole("button", USE_COPY));
        expect(getCustomCurve(zone)).not.toBe(curve);
        expect(zone.modulators[0].secondarySource.curve).toBe(curve);
        expect(screen.queryByRole("button", USE_COPY)).toBeNull();
    });

    it("gives only this modulator a copy of a shared curve", () => {
        const { session, zone, other } = createSession();
        const shared = addCurve(session, "Shared");
        zone.setModulators([createModulator(shared)]);
        other.setModulators([createModulator(shared)]);
        openEditor(session);

        fireEvent.click(screen.getByRole("button", USE_COPY));

        expect(getCustomCurve(zone).name).toBe("Shared-1");
        expect(getCustomCurve(other)).toBe(shared);
        // Nothing else uses the copy, so there is no need for another one
        expect(screen.queryByRole("button", USE_COPY)).toBeNull();
        moveFirstPoint();
        expect(getCustomCurve(zone).points[0].y).toBe(CURVE_CENTER);
        expect(shared.points).toEqual(STRAIGHT_LINE);
        expectAllUpToDate(session);
    });

    it("counts a stereo pair as one modulator, whose zones share the copy", () => {
        const { session, zone, partner, other } = createSession();
        const shared = addCurve(session, "Shared");
        zone.setModulators([createModulator(shared)]);
        partner.setModulators([createModulator(shared)]);
        openEditor(session, true);
        expect(screen.queryByRole("button", USE_COPY)).toBeNull();

        const [, instrument] = session.document.instruments;
        act(() => {
            session.history.do([
                new EditModulatorsAction(instrument, other, [
                    createModulator(shared)
                ])
            ]);
        });
        fireEvent.click(screen.getByRole("button", USE_COPY));

        expect(getCustomCurve(zone).name).toBe("Shared-1");
        expect(getCustomCurve(partner)).toBe(getCustomCurve(zone));
        expect(getCustomCurve(other)).toBe(shared);
        expect(screen.queryByRole("button", USE_COPY)).toBeNull();
        expectAllUpToDate(session);
    });

    // A paste of the instrument would get the other curve while their points are equal
    it("gives a renamed curve a name of its own", () => {
        const { session, zone } = createSession();
        addCurve(session, "Taken");
        addCurve(session, "");
        const curve = addCurve(session, "Mine");
        zone.setModulators([createModulator(curve)]);
        openEditor(session);
        const names = [
            ["Taken", "Taken-1"],
            // Its own name is free
            ["Taken", "Taken-1"],
            ["", "New curve"],
            ["Other", "Other"]
        ];
        for (const [typed, name] of names) {
            const field = screen.getByRole("textbox", { name: "Curve name" });
            fireEvent.change(field, { target: { value: typed } });
            fireEvent.blur(field);
            expect(curve.name).toBe(name);
            expect(screen.queryByDisplayValue(name)).not.toBeNull();
        }
        expectAllUpToDate(session);
    });

    it("gives the focus back only when it was in the editor", () => {
        for (const isElsewhere of [true, false]) {
            const { session } = openNewModulator();
            const other = document.createElement("button");
            document.body.append(other);
            if (isElsewhere) {
                other.focus();
            }
            fireEvent.click(screen.getByRole("button", { name: /Back/ }));
            expect(document.activeElement === other).toBe(isElsewhere);
            expect(document.activeElement).not.toBe(document.body);
            other.remove();
            cleanup();
            session.history.undo();
        }
    });

    it("leaves the shared curve alone when an undo takes the copy during a drag", () => {
        const { session, zone, other } = createSession();
        const shared = addCurve(session, "Shared");
        zone.setModulators([createModulator(shared)]);
        other.setModulators([createModulator(shared)]);
        openEditor(session);
        fireEvent.click(screen.getByRole("button", USE_COPY));
        const graph = screen.getByRole("application");
        // jsdom has no pointer capture and no layout
        graph.setPointerCapture = () => undefined;
        graph.getBoundingClientRect = () => new DOMRect(0, 0, 512, 512);
        const bottomLeft = { pointerId: 1, clientX: 0, clientY: 512 };
        fireEvent.pointerDown(graph, bottomLeft);
        fireEvent.pointerMove(graph, { ...bottomLeft, clientY: 256 });
        expect(getDrawnPoints()[0].y).toBe(CURVE_CENTER);
        act(() => {
            session.history.undo();
        });
        expect(getCustomCurve(zone)).toBe(shared);
        fireEvent.pointerMove(graph, { ...bottomLeft, clientY: 128 });
        fireEvent.pointerUp(graph, { ...bottomLeft, clientY: 128 });
        expect(shared.points).toEqual(STRAIGHT_LINE);
        expect(getDrawnPoints()).toEqual(STRAIGHT_LINE);
    });

    it("closes when the bank goes to SF2 mode", () => {
        const { session, zone } = createSession();
        zone.setModulators([createModulator(ModulatorCurveTypes.linear)]);
        openEditor(session);

        act(() => {
            session.history.do([new SetBankFormatAction("sfe", "sf2")]);
        });

        expect(screen.queryByRole("application")).toBeNull();
        expect(document.querySelector("[inert]")).toBeNull();
    });

    it("closes when an undo takes the modulator away", () => {
        const { session, zone } = openNewModulator();

        act(() => {
            session.history.undo();
        });

        expect(zone.modulators).toHaveLength(0);
        expect(screen.queryByRole("application")).toBeNull();
        expect(document.querySelector("[inert]")).toBeNull();
    });

    it("stays closed when a redo brings the modulator back", () => {
        const { session } = openNewModulator();

        act(() => {
            session.history.undo();
        });
        act(() => {
            session.history.redo();
        });

        expect(screen.queryByRole("application")).toBeNull();
    });
});
