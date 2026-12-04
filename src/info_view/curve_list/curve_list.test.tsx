// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    CustomCurve,
    GeneratorTypes,
    Modulator,
    ModulatorSource
} from "spessasynth_core";
import { BankEditorContext } from "../../bank_editor/bank_editor_context.ts";
import { SetBankFormatAction } from "../../core_backend/set_bank_format_action.ts";
import { DialogsContext } from "../../dialogs/dialogs_context.ts";
import { DeleteZoneAction } from "../../generator_table/delete_zone_action.ts";
import { LayoutContext } from "../../layout/layout_context.ts";
import { LocaleList } from "../../locale/locale_list.ts";
import {
    createTestSession,
    expectMirrorUpToDate,
    expectViewsUpToDate,
    publishSetUp
} from "../../test_utils/bank_fixture.ts";
import { getObjectId } from "../../utils/object_id.ts";
import { CurveList } from "./curve_list.tsx";

// The virtualizer renders no rows in jsdom
vi.mock("../../menu_list/virtual_item_list.tsx", () => ({
    VirtualItemList: <T extends object>({
        items,
        renderItem
    }: {
        items: readonly T[];
        renderItem: (item: T, index: number) => ReactNode;
    }) => (
        <div role="list">
            {items.map((item, index) => (
                <div key={getObjectId(item)}>{renderItem(item, index)}</div>
            ))}
        </div>
    )
}));

const i18n = i18next.createInstance();
await i18n.init({ resources: LocaleList, lng: "en", fallbackLng: "en" });

const POINTS = [
    { x: 0, y: 16_384 },
    { x: 16_384, y: 100 }
];

/**
 * Shows the list of a bank with the curves "Attack", "Used" and "Release", where a modulator uses
 * the second one.
 */
function renderList() {
    const session = createTestSession();
    session.history.do([new SetBankFormatAction("sf2", "sfe")]);
    const { bank, instruments } = session.document;
    const [attack, used, release] = ["Attack", "Used", "Release"].map(
        (name) => new CustomCurve(POINTS, name)
    );
    // Without the curves of the standard default modulators
    bank.defaultModulators = [];
    bank.customCurves = [attack, used, release];
    const [zone] = instruments[0].zones;
    zone.setModulators([
        new Modulator(
            new ModulatorSource(0, used),
            new ModulatorSource(),
            GeneratorTypes.fineTune,
            50,
            0
        )
    ]);
    publishSetUp(session);
    render(
        <I18nextProvider i18n={i18n}>
            <LayoutContext value="desktop">
                <BankEditorContext
                    value={{
                        session,
                        apply: (actions, mergeKey) =>
                            session.history.do(actions, mergeKey),
                        setView: vi.fn(),
                        playSample: vi.fn()
                    }}
                >
                    <DialogsContext
                        value={{
                            pickElement: () => Promise.resolve(undefined),
                            askNumber: () => Promise.resolve(undefined),
                            openDialog: () => Promise.resolve(undefined)
                        }}
                    >
                        <CurveList onBack={vi.fn()} />
                    </DialogsContext>
                </BankEditorContext>
            </LayoutContext>
        </I18nextProvider>
    );
    return {
        getNames: () => bank.customCurves.map((c) => c.name),
        getLastCurve: () => bank.customCurves.at(-1),
        undo: () =>
            act(() => {
                session.history.undo();
            }),
        deleteZoneOfUsed: () =>
            act(() => {
                session.history.do([
                    new DeleteZoneAction(instruments[0], zone)
                ]);
            }),
        expectAllUpToDate: () => {
            expectViewsUpToDate(session);
            expectMirrorUpToDate(session);
        }
    };
}

const getButton = (name: string) =>
    screen.getByRole<HTMLButtonElement>("button", { name });

const getShownNames = () =>
    [...document.querySelectorAll(".curve_list_name")].map(
        (e) => e.textContent
    );

const isEditorOpen = () => screen.queryByRole("application") !== null;

describe("CurveList", () => {
    afterEach(cleanup);

    it("searches by name", () => {
        renderList();
        expect(getShownNames()).toEqual(["Attack", "Used", "Release"]);
        const search = screen.getByRole("searchbox");
        fireEvent.change(search, { target: { value: " rel" } });
        expect(getShownNames()).toEqual(["Release"]);
        fireEvent.change(search, { target: { value: "decay" } });
        expect(getShownNames()).toEqual([]);
        expect(screen.queryByText("No curve has this name.")).not.toBeNull();
    });

    it("makes a new curve and opens it, until an undo", () => {
        const { getNames, undo, expectAllUpToDate } = renderList();
        fireEvent.click(getButton("New"));
        expect(getNames()).toEqual(["Attack", "Used", "Release", "New curve"]);
        expect(isEditorOpen()).toBe(true);
        expect(
            screen.getByRole<HTMLInputElement>("textbox", {
                name: "Curve name"
            }).value
        ).toBe("New curve");
        expectAllUpToDate();

        undo();
        expect(getNames()).toEqual(["Attack", "Used", "Release"]);
        expect(isEditorOpen()).toBe(false);
        expectAllUpToDate();
    });

    it("ends a search that would hide a new curve", () => {
        const list = renderList();
        const search = screen.getByRole<HTMLInputElement>("searchbox");
        fireEvent.change(search, { target: { value: "attack" } });
        fireEvent.click(getButton("New"));
        expect(search.value).toBe("");
        expect(getShownNames()).toEqual(list.getNames());
    });

    it("keeps a search that finds the new copy", () => {
        renderList();
        const search = screen.getByRole<HTMLInputElement>("searchbox");
        fireEvent.change(search, { target: { value: "attack" } });
        fireEvent.click(getButton("Duplicate Attack"));
        expect(search.value).toBe("attack");
        expect(getShownNames()).toEqual(["Attack", "Attack-1"]);
    });

    it("duplicates a curve under a free name", () => {
        const { getNames, getLastCurve, expectAllUpToDate } = renderList();
        fireEvent.click(getButton("Duplicate Attack"));
        expect(getNames()).toEqual(["Attack", "Used", "Release", "Attack-1"]);
        expect(getLastCurve()?.points).toEqual(POINTS);
        expectAllUpToDate();
    });

    it("deletes an unused curve, but not a used one", () => {
        const { getNames, undo, expectAllUpToDate } = renderList();
        expect(
            getButton("A curve can be deleted when no modulator uses it")
                .disabled
        ).toBe(true);

        fireEvent.click(getButton("Delete Attack"));
        expect(getNames()).toEqual(["Used", "Release"]);
        expect(getShownNames()).toEqual(["Used", "Release"]);
        expectAllUpToDate();

        undo();
        expect(getShownNames()).toEqual(["Attack", "Used", "Release"]);
        expectAllUpToDate();
    });

    it("keeps a curve whose zone was deleted and came back", () => {
        const { getNames, undo, deleteZoneOfUsed, expectAllUpToDate } =
            renderList();
        deleteZoneOfUsed();
        expect(getButton("Delete unused (3)").disabled).toBe(false);
        undo();
        fireEvent.click(getButton("Delete unused (2)"));
        expect(getNames()).toEqual(["Used"]);
        expectAllUpToDate();
    });

    it("deletes every unused curve at once, until an undo", () => {
        const { getNames, undo, expectAllUpToDate } = renderList();
        fireEvent.click(getButton("Delete unused (2)"));
        expect(getNames()).toEqual(["Used"]);
        expect(getButton("Delete unused (0)").disabled).toBe(true);
        expectAllUpToDate();

        undo();
        expect(getNames()).toEqual(["Attack", "Used", "Release"]);
        expectAllUpToDate();
    });
});
