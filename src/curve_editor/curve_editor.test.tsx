// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen
} from "@testing-library/react";
import { LayoutContext } from "../layout/layout_context.ts";
import { type DialogsAPI, DialogsContext } from "../dialogs/dialogs_context.ts";
import {
    CURVE_RANGE,
    type CurvePoint,
    inputToX,
    outputToY
} from "./curve_points.ts";
import { CurveEditor } from "./curve_editor.tsx";

const START = { x: 0, y: 0 };
const LOW = { x: inputToX(32), y: outputToY(25, false) };
const HIGH = { x: inputToX(64), y: outputToY(75, false) };
const MIDDLE = { x: inputToX(96), y: outputToY(50, false) };
const END = { x: CURVE_RANGE, y: CURVE_RANGE };
const POINTS: readonly CurvePoint[] = [START, LOW, HIGH, MIDDLE, END];

const PIXEL = CURVE_RANGE / 512;

const DIALOGS: DialogsAPI = {
    pickElement: () => Promise.resolve(undefined),
    askNumber: () => Promise.resolve(undefined),
    openDialog: () => Promise.resolve(undefined)
};

beforeEach(() => {
    // jsdom has no pointer capture and no layout
    Object.defineProperty(Element.prototype, "setPointerCapture", {
        value: () => undefined,
        configurable: true
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 512, 512)
    );
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

const at = ({ x, y }: CurvePoint) => ({
    pointerId: 1,
    pointerType: "mouse",
    clientX: x / PIXEL,
    clientY: (CURVE_RANGE - y) / PIXEL
});

/**
 * Renders the editor with a history of its own, as the bank's has.
 */
function renderEditor(
    initialHistory = [POINTS],
    layout: "desktop" | "phone" = "desktop"
) {
    const onChange =
        vi.fn<(points: readonly CurvePoint[], stepId?: number) => void>();

    const Editor = () => {
        const [history, setHistory] = useState(initialHistory);
        const [position, setPosition] = useState(initialHistory.length - 1);
        return (
            <LayoutContext value={layout}>
                <DialogsContext value={DIALOGS}>
                    <button
                        type="button"
                        onClick={() => setPosition(position - 1)}
                    >
                        Undo
                    </button>
                    <button
                        type="button"
                        onClick={() => setPosition(position + 1)}
                    >
                        Redo
                    </button>
                    <CurveEditor
                        curveId={1}
                        points={history[position]}
                        isBipolar={false}
                        onChange={(points, stepId) => {
                            onChange(points, stepId);
                            setHistory([
                                ...history.slice(0, position + 1),
                                points
                            ]);
                            setPosition(position + 1);
                        }}
                    >
                        {null}
                    </CurveEditor>
                </DialogsContext>
            </LayoutContext>
        );
    };

    render(<Editor />);
    const graph = screen.getByRole("application");

    const getDots = (selector: string) => {
        const path = graph.querySelector(selector)?.getAttribute("d") ?? "";
        return Array.from(
            path.matchAll(/M(\d+),(\d+)h0/g),
            ([, x, y]): CurvePoint => ({
                x: Number(x),
                y: CURVE_RANGE - Number(y)
            })
        );
    };

    return {
        graph,
        onChange,
        getPoints: () => getDots(".curve_graph_dots"),
        getSelected: () => getDots(".curve_graph_dots.selected"),
        /**
         * @returns false when the editor used the key, so the app leaves it alone
         */
        press: (key: string, init: KeyboardEventInit = {}) =>
            fireEvent.keyDown(graph, { key, ...init }),
        undo: () =>
            fireEvent.click(screen.getByRole("button", { name: "Undo" })),
        redo: () =>
            fireEvent.click(screen.getByRole("button", { name: "Redo" })),
        drag: (from: CurvePoint, to: CurvePoint) => {
            fireEvent.pointerDown(graph, at(from));
            fireEvent.pointerMove(graph, at(to));
            fireEvent.pointerUp(graph, at(to));
            fireEvent.lostPointerCapture(graph, at(to));
        },
        pickMode: (mode: "points" | "draw" | "select") =>
            fireEvent.click(
                screen.getByRole("radio", {
                    name: `curveEditorLocale.mode.${mode}`
                })
            )
    };
}

describe("the selection", () => {
    it("gives a typed value to its own point when another one is pressed", () => {
        const editor = renderEditor();
        editor.drag(LOW, LOW);
        const field = screen.getByRole("textbox", {
            name: "curveEditorLocale.point.output"
        });
        field.focus();
        fireEvent.change(field, { target: { value: "10%" } });
        fireEvent.pointerDown(editor.graph, at(HIGH));
        // What the browser does after the event
        editor.graph.focus();
        const moved = { ...LOW, y: outputToY(10, false) };
        expect(editor.onChange).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, moved),
            undefined
        );
        expect(editor.getSelected()).toEqual([HIGH]);

        // The press still drags the point it landed on
        const target = { x: HIGH.x, y: outputToY(90, false) };
        fireEvent.pointerMove(editor.graph, at(target));
        fireEvent.pointerUp(editor.graph, at(target));
        expect(editor.getPoints()).toEqual(
            POINTS.with(1, moved).with(2, target)
        );
    });

    it.each(["points", "select"] as const)(
        "takes the pressed point when its typed value moves it away (%s)",
        (mode) => {
            const editor = renderEditor();
            editor.drag(LOW, LOW);
            editor.pickMode(mode);
            const field = screen.getByRole("textbox", {
                name: "curveEditorLocale.point.output"
            });
            field.focus();
            fireEvent.change(field, { target: { value: "10%" } });
            editor.drag(LOW, LOW);
            const moved = { ...LOW, y: outputToY(10, false) };
            expect(editor.getPoints()).toEqual(POINTS.with(1, moved));
            expect(editor.getSelected()).toEqual([moved]);
        }
    );

    it("takes the point a new one would cover", () => {
        const editor = renderEditor();
        fireEvent.change(screen.getByRole("combobox"), {
            target: { value: "grid" }
        });
        const place = { x: 20 * PIXEL, y: 20 * PIXEL };
        editor.drag(place, place);
        expect(editor.getSelected()).toEqual([START]);
        expect(editor.onChange).not.toHaveBeenCalled();
    });

    it("steps from a typed value on phones", () => {
        const editor = renderEditor([POINTS], "phone");
        editor.drag(LOW, LOW);
        const field = screen.getByRole("textbox", {
            name: "curveEditorLocale.point.output"
        });
        field.focus();
        fireEvent.change(field, { target: { value: "50%" } });
        const button = screen.getByRole("button", {
            name: "curveEditorLocale.point.outputUp"
        });
        fireEvent.pointerDown(button);
        fireEvent.pointerUp(button);
        // What the browser does after the event
        button.focus();
        expect(editor.getSelected()).toEqual([
            { ...LOW, y: outputToY(51, false) }
        ]);
    });

    it("ends a held step button when another finger picks a point", () => {
        vi.useFakeTimers();
        const editor = renderEditor([POINTS], "phone");
        editor.drag(LOW, LOW);
        fireEvent.pointerDown(
            screen.getByRole("button", {
                name: "curveEditorLocale.point.outputUp"
            })
        );
        expect(editor.onChange).toHaveBeenCalledOnce();
        fireEvent.pointerDown(editor.graph, { ...at(HIGH), pointerId: 2 });
        fireEvent.pointerUp(editor.graph, { ...at(HIGH), pointerId: 2 });
        expect(editor.getSelected()).toEqual([HIGH]);
        act(() => {
            vi.advanceTimersByTime(5000);
        });
        vi.useRealTimers();
        expect(editor.onChange).toHaveBeenCalledOnce();
    });

    it("does not move to another point with a tool or a drawn line", () => {
        const editor = renderEditor();
        editor.drag(LOW, LOW);
        fireEvent.click(
            screen.getByRole("button", {
                name: /curveEditorLocale\.tools\.reverse/
            })
        );
        expect(editor.getPoints()).toHaveLength(POINTS.length);
        expect(editor.getSelected()).toEqual([]);

        cleanup();
        const drawn = renderEditor([[START, HIGH, END]]);
        drawn.drag(HIGH, HIGH);
        drawn.pickMode("draw");
        drawn.drag(
            { x: inputToX(20), y: outputToY(5, false) },
            { x: inputToX(100), y: outputToY(95, false) }
        );
        expect(drawn.onChange).toHaveBeenCalledOnce();
        expect(drawn.getSelected()).toEqual([]);
    });
});

describe("the focus", () => {
    it.each(["Enter", "Escape"])(
        "is on the graph after %s in a field, so Delete removes the point",
        (key) => {
            const editor = renderEditor();
            editor.drag(LOW, LOW);
            const field = screen.getByRole("textbox", {
                name: "curveEditorLocale.point.output"
            });
            field.focus();
            fireEvent.keyDown(field, { key });
            expect(document.activeElement).toBe(editor.graph);
        }
    );
});

describe("the strength of a shape", () => {
    it("is not offered for a vertical step, which has nothing to fill", () => {
        const editor = renderEditor([
            [START, LOW, { x: LOW.x, y: HIGH.y }, END]
        ]);
        fireEvent.pointerDown(editor.graph, { ...at(LOW), button: 0 });
        fireEvent.pointerUp(editor.graph, at(LOW));
        fireEvent.pointerDown(editor.graph, {
            ...at({ x: LOW.x, y: HIGH.y }),
            button: 0,
            shiftKey: true
        });
        const button = screen.getByRole("button", {
            name: /curveEditorLocale\.tools\.concave/
        });
        fireEvent.click(button);
        expect(editor.onChange).not.toHaveBeenCalled();
        expect(button.getAttribute("aria-pressed")).toBe("false");
    });

    it("does not come back with a redo when an undo ended its drag", () => {
        const editor = renderEditor();
        fireEvent.click(
            screen.getByRole("button", {
                name: /curveEditorLocale\.tools\.concave/
            })
        );
        const filled = editor.getPoints();
        fireEvent.change(screen.getByRole("slider"), {
            target: { value: "40" }
        });
        expect(editor.getPoints()).not.toEqual(filled);
        editor.undo();
        expect(editor.getPoints()).toEqual(POINTS);
        fireEvent.pointerUp(screen.getByRole("slider"));
        editor.redo();
        expect(editor.getPoints()).toEqual(filled);
    });

    it("is stored when the focus leaves before the arrow key is up", () => {
        const editor = renderEditor();
        fireEvent.click(
            screen.getByRole("button", {
                name: /curveEditorLocale\.tools\.concave/
            })
        );
        const slider = screen.getByRole("slider");
        slider.focus();
        fireEvent.change(slider, { target: { value: "40" } });
        editor.graph.focus();
        expect(editor.onChange).toHaveBeenCalledTimes(2);
        expect(editor.onChange).toHaveBeenLastCalledWith(
            editor.getPoints(),
            undefined
        );
    });

    it("does not take over the number of steps", () => {
        const editor = renderEditor();
        fireEvent.click(
            screen.getByRole("button", {
                name: /curveEditorLocale\.tools\.steps/
            })
        );
        fireEvent.change(screen.getByRole("slider"), {
            target: { value: "12" }
        });
        editor.undo();
        const slider = screen.getByRole<HTMLInputElement>("slider");
        fireEvent.pointerUp(slider);
        expect(slider.value).toBe("100");
    });

    it("goes back when the browser cancels the drag", () => {
        renderEditor();
        const slider = screen.getByRole<HTMLInputElement>("slider");
        expect(slider.value).toBe("100");
        fireEvent.change(slider, { target: { value: "30" } });
        expect(slider.value).toBe("30");
        fireEvent.pointerCancel(slider);
        expect(slider.value).toBe("100");
    });
});

it("keeps the selection when the text dialog changes nothing", async () => {
    const openDialog = vi
        .spyOn(DIALOGS, "openDialog")
        .mockResolvedValue(POINTS.map((p) => ({ ...p })));
    const editor = renderEditor();
    editor.press("a", { ctrlKey: true });
    fireEvent.click(
        screen.getByRole("button", { name: "curveEditorLocale.text.button" })
    );
    await act(() => Promise.resolve());
    expect(openDialog).toHaveBeenCalledOnce();
    expect(editor.getSelected()).toEqual(POINTS);
    expect(editor.onChange).not.toHaveBeenCalled();
});

describe("the keys of the graph", () => {
    it("picks the points one by one with Page Up and Page Down", () => {
        const editor = renderEditor();
        expect(editor.getSelected()).toEqual([]);
        for (const point of [START, LOW, HIGH, MIDDLE, END, END]) {
            expect(editor.press("PageDown")).toBe(false);
            expect(editor.getSelected()).toEqual([point]);
        }
        for (const point of [MIDDLE, HIGH, LOW, START, START]) {
            expect(editor.press("PageUp")).toBe(false);
            expect(editor.getSelected()).toEqual([point]);
        }
        cleanup();
        const other = renderEditor();
        other.press("PageUp");
        expect(other.getSelected()).toEqual([END]);
        expect(other.onChange).not.toHaveBeenCalled();
    });

    it("moves the selected point with the arrows", () => {
        const editor = renderEditor();
        editor.press("PageDown");
        editor.press("PageDown");
        const steps = [
            ["ArrowRight", false, 33, 25],
            ["ArrowUp", false, 33, 26],
            ["ArrowLeft", false, 32, 26],
            ["ArrowDown", false, 32, 25],
            ["ArrowRight", true, 42, 25],
            ["ArrowUp", true, 42, 35],
            ["ArrowLeft", true, 32, 35],
            ["ArrowDown", true, 32, 25]
        ] as const;
        for (const [key, shiftKey, input, output] of steps) {
            expect(editor.press(key, { shiftKey })).toBe(false);
            const moved = { x: inputToX(input), y: outputToY(output, false) };
            expect(editor.onChange).toHaveBeenLastCalledWith(
                POINTS.with(1, moved),
                expect.any(Number)
            );
            expect(editor.getSelected()).toEqual([moved]);
        }
        expect(editor.onChange).toHaveBeenCalledTimes(steps.length);
    });

    it("goes to the next whole value from a place between two", () => {
        const editor = renderEditor([
            [START, { x: inputToX(5.6), y: outputToY(20.4, false) }, END]
        ]);
        fireEvent.keyDown(editor.graph, { key: "PageDown" });
        fireEvent.keyDown(editor.graph, { key: "PageDown" });
        fireEvent.keyDown(editor.graph, { key: "ArrowRight" });
        expect(editor.getPoints()[1].x).toBe(inputToX(6));
        fireEvent.keyDown(editor.graph, { key: "ArrowDown" });
        expect(editor.getPoints()[1].y).toBe(outputToY(20, false));
    });

    it("merges the steps of the same points only", () => {
        const editor = renderEditor();
        const keys = ["PageDown", "ArrowUp", "ArrowUp", "PageDown", "ArrowUp"];
        for (const key of keys) {
            editor.press(key);
        }
        const [first, second, other] = editor.onChange.mock.calls.map(
            ([, stepId]) => stepId
        );
        expect(second).toBe(first);
        expect(other).not.toBe(first);
    });

    it("moves the ends only up and down", () => {
        const editor = renderEditor();
        editor.press("PageDown");
        editor.press("ArrowRight");
        expect(editor.onChange).not.toHaveBeenCalled();
        editor.press("ArrowUp");
        expect(editor.onChange).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(0, { x: 0, y: outputToY(1, false) }),
            expect.any(Number)
        );
    });

    it("selects everything with Ctrl+A, and moves it together", () => {
        for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
            const editor = renderEditor();
            expect(editor.press("a", init)).toBe(false);
            expect(editor.getSelected()).toEqual(POINTS);
            editor.press("ArrowRight");
            const by = inputToX(1);
            expect(editor.getPoints()).toEqual([
                START,
                ...[LOW, HIGH, MIDDLE].map(({ x, y }) => ({ x: x + by, y })),
                END
            ]);
            cleanup();
        }
    });

    it("removes the selected points, but not the ends", () => {
        for (const key of ["Delete", "Backspace"]) {
            const editor = renderEditor();
            editor.press("PageDown");
            editor.press("PageDown");
            expect(editor.press(key)).toBe(false);
            expect(editor.onChange).toHaveBeenCalledExactlyOnceWith(
                [START, HIGH, MIDDLE, END],
                undefined
            );
            expect(editor.getSelected()).toEqual([]);
            // A held key does not go on to the next point
            editor.press(key);
            expect(editor.onChange).toHaveBeenCalledOnce();
            editor.press("a", { ctrlKey: true });
            editor.press(key);
            expect(editor.getPoints()).toEqual([START, END]);
            cleanup();
        }
    });

    it("drops the selection with Escape", () => {
        const editor = renderEditor();
        editor.press("a", { ctrlKey: true });
        editor.press("Escape");
        expect(editor.getSelected()).toEqual([]);
        expect(editor.onChange).not.toHaveBeenCalled();
    });

    it("drops only the drag with Escape while there is one", () => {
        const editor = renderEditor();
        fireEvent.pointerDown(editor.graph, at(LOW));
        fireEvent.pointerMove(editor.graph, at({ x: LOW.x, y: 0 }));
        expect(editor.getPoints()).not.toEqual(POINTS);
        editor.press("Escape");
        expect(editor.getPoints()).toEqual(POINTS);
        expect(editor.getSelected()).toEqual([LOW]);
    });

    it("changes nothing without a selection", () => {
        const editor = renderEditor();
        for (const key of ["ArrowUp", "ArrowLeft", "Delete", "Escape"]) {
            // The page does not scroll either
            expect(editor.press(key)).toBe(false);
        }
        expect(editor.onChange).not.toHaveBeenCalled();
    });

    it("leaves undo, redo, save and Tab to the app", () => {
        const editor = renderEditor();
        editor.press("a", { ctrlKey: true });
        for (const key of ["z", "Z", "y", "s"]) {
            expect(editor.press(key, { ctrlKey: true })).toBe(true);
            expect(editor.press(key, { metaKey: true })).toBe(true);
        }
        expect(editor.press("Tab")).toBe(true);
        expect(editor.press("a")).toBe(true);
        expect(editor.onChange).not.toHaveBeenCalled();
        expect(editor.getSelected()).toEqual(POINTS);
    });

    // Alt+Left and Right go back and forward between the elements (use_element_history_keys.ts)
    it("leaves Alt and the arrows to the app", () => {
        const editor = renderEditor();
        editor.press("PageDown");
        editor.press("PageDown");
        expect(editor.press("ArrowLeft", { altKey: true })).toBe(true);
        expect(editor.onChange).not.toHaveBeenCalled();
    });
});

describe("the pointer", () => {
    it("adds a point, selects it and makes one change", () => {
        const editor = renderEditor();
        const added = { x: inputToX(48), y: outputToY(0, false) };
        editor.drag({ x: inputToX(44), y: 1600 }, added);
        expect(editor.onChange).toHaveBeenCalledExactlyOnceWith(
            POINTS.toSpliced(2, 0, added),
            undefined
        );
        expect(editor.getSelected()).toEqual([added]);
    });

    it("makes no change when a point is dragged back to its place", () => {
        const editor = renderEditor();
        fireEvent.pointerDown(editor.graph, at(LOW));
        fireEvent.pointerMove(editor.graph, at(HIGH));
        expect(editor.getPoints()).not.toEqual(POINTS);
        fireEvent.pointerMove(editor.graph, at(LOW));
        fireEvent.pointerUp(editor.graph, at(LOW));
        expect(editor.onChange).not.toHaveBeenCalled();
        expect(editor.getPoints()).toEqual(POINTS);
    });

    it("snaps to what is picked", () => {
        const editor = renderEditor();
        const place = { x: LOW.x + 1600, y: LOW.y + 1600 };
        const snapped = [
            ["off", place],
            ["values", { x: inputToX(45), y: outputToY(35, false) }],
            ["grid", { x: inputToX(48), y: 6144 }]
        ] as const;
        for (const [snap, expected] of snapped) {
            fireEvent.change(screen.getByRole("combobox"), {
                target: { value: snap }
            });
            editor.drag(LOW, place);
            expect(editor.getPoints()).toEqual(POINTS.with(1, expected));
            editor.undo();
        }
    });

    it("draws in draw mode and selects in select mode", () => {
        const editor = renderEditor();
        editor.pickMode("select");
        editor.drag({ x: 3200, y: 3200 }, { x: 9600, y: 12_800 });
        expect(editor.getSelected()).toEqual([LOW, HIGH]);
        expect(editor.onChange).not.toHaveBeenCalled();
        editor.pickMode("draw");
        const from = { x: 3200, y: 9600 };
        const to = { x: 9600, y: 9600 };
        editor.drag(from, to);
        expect(editor.onChange).toHaveBeenCalledOnce();
        expect(editor.getPoints()).toEqual(
            expect.arrayContaining([START, from, to, MIDDLE, END])
        );
        expect(editor.getPoints()).not.toContainEqual(HIGH);
    });

    it("moves a box selection together and keeps it selected", () => {
        const editor = renderEditor();
        editor.pickMode("select");
        editor.drag({ x: 3200, y: 3200 }, { x: 9600, y: 12_800 });
        const by = inputToX(10);
        editor.drag(LOW, { x: LOW.x + by, y: LOW.y });
        const moved = [LOW, HIGH].map(({ x, y }) => ({ x: x + by, y }));
        expect(editor.getPoints()).toEqual([START, ...moved, MIDDLE, END]);
        expect(editor.getSelected()).toEqual(moved);
    });

    it("does not add a point that Delete removed before its release", () => {
        const editor = renderEditor();
        const place = { x: inputToX(112), y: 0 };
        fireEvent.pointerDown(editor.graph, at(place));
        expect(editor.getPoints()).toHaveLength(6);
        editor.press("Delete");
        expect(editor.getPoints()).toEqual(POINTS);
        fireEvent.pointerMove(editor.graph, at(END));
        fireEvent.pointerUp(editor.graph, at(END));
        expect(editor.onChange).not.toHaveBeenCalled();
        expect(editor.getPoints()).toEqual(POINTS);
        editor.drag(LOW, { x: LOW.x, y: 0 });
        expect(editor.onChange).toHaveBeenCalledOnce();
    });

    it("stores nothing when a key moved the point back during the drag", () => {
        const editor = renderEditor();
        const place = { x: 0, y: outputToY(1, false) };
        fireEvent.pointerDown(editor.graph, at(START));
        fireEvent.pointerMove(editor.graph, at(place));
        editor.press("ArrowDown");
        fireEvent.pointerUp(editor.graph, at(place));
        expect(editor.onChange).not.toHaveBeenCalled();
    });

    // The key changes the curve at once, so the release of the drag must not replace that
    it.each(["Delete", "ArrowUp"])(
        "makes one change when %s is pressed during a drag",
        (key) => {
            const editor = renderEditor();
            fireEvent.pointerDown(editor.graph, at(LOW));
            fireEvent.pointerMove(editor.graph, at({ x: LOW.x, y: 0 }));
            editor.press(key);
            fireEvent.pointerUp(editor.graph, at({ x: LOW.x, y: 0 }));
            expect(editor.onChange).toHaveBeenCalledOnce();
        }
    );
});

describe("changes from outside", () => {
    it("does not select a point the curve no longer has", () => {
        const editor = renderEditor();
        const added = { x: inputToX(112), y: 0 };
        editor.drag(added, added);
        expect(editor.getSelected()).toEqual([added]);
        editor.undo();
        expect(editor.getPoints()).toEqual(POINTS);
        expect(editor.getSelected()).toEqual([]);
        editor.redo();
        expect(editor.getSelected()).toEqual([]);
        editor.undo();
        editor.onChange.mockClear();
        for (const key of ["ArrowUp", "Delete"]) {
            editor.press(key);
        }
        expect(editor.onChange).not.toHaveBeenCalled();
    });

    // The curve has as many points again, but the index of the new one is another point's
    it("selects no other point when a deleted one comes back", () => {
        const place = { x: inputToX(112), y: 0 };
        for (const isHeld of [true, false]) {
            const editor = renderEditor();
            editor.drag(LOW, LOW);
            editor.press("Delete");
            if (isHeld) {
                fireEvent.pointerDown(editor.graph, at(place));
            } else {
                editor.drag(place, place);
                editor.undo();
            }
            expect(editor.getPoints()).toHaveLength(isHeld ? 5 : 4);
            editor.undo();
            expect(editor.getPoints()).toEqual(POINTS);
            expect(editor.getSelected()).toEqual([]);
            cleanup();
        }
    });

    it("has nothing selected when an undo leaves a shorter curve", () => {
        const editor = renderEditor([[START, END], POINTS]);
        editor.press("PageUp");
        expect(editor.getSelected()).toEqual([END]);
        editor.undo();
        expect(editor.getSelected()).toEqual([]);
        editor.press("PageDown");
        expect(editor.getSelected()).toEqual([START]);
    });

    it("keeps the selection when only the place of a point changes", () => {
        const editor = renderEditor();
        editor.drag(LOW, { x: LOW.x, y: 0 });
        editor.undo();
        expect(editor.getSelected()).toEqual([LOW]);
    });

    it("ends a drag for good, also when a redo brings the points back", () => {
        const editor = renderEditor([POINTS.with(3, END), POINTS]);
        const place = { x: LOW.x, y: 0 };
        fireEvent.pointerDown(editor.graph, at(LOW));
        fireEvent.pointerMove(editor.graph, at(place));
        editor.undo();
        editor.redo();
        fireEvent.pointerMove(editor.graph, at(place));
        fireEvent.pointerUp(editor.graph, at(place));
        expect(editor.onChange).not.toHaveBeenCalled();
        expect(editor.getPoints()).toEqual(POINTS);
    });

    // The drag holds all points from when it started
    it("does not bring an undone change back with a drag", () => {
        const lowered = POINTS.with(3, { x: MIDDLE.x, y: 0 });
        const editor = renderEditor([POINTS, lowered]);
        const place = { x: LOW.x, y: 0 };
        fireEvent.pointerDown(editor.graph, at(LOW));
        fireEvent.pointerMove(editor.graph, at(place));
        editor.undo();
        fireEvent.pointerUp(editor.graph, at(place));
        expect(editor.getPoints()).toContainEqual(MIDDLE);
    });
});

/**
 * Fills in steps and changes their number to 4.
 */
function fillSteps() {
    fireEvent.click(
        screen.getByRole("button", { name: "curveEditorLocale.tools.steps" })
    );
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "5" } });
    fireEvent.change(slider, { target: { value: "4" } });
    fireEvent.pointerUp(slider);
}

describe("the slider of the steps", () => {
    it("changes the whole curve", () => {
        const editor = renderEditor();
        fillSteps();
        expect(editor.onChange).toHaveBeenCalledTimes(2);
        expect(editor.getPoints()).toEqual(editor.onChange.mock.lastCall?.[0]);
        expect(editor.getPoints()).toHaveLength(8);
    });

    // The preview has another number of points, which must not drop the selected part
    it("changes the selected part", () => {
        const editor = renderEditor();
        editor.pickMode("select");
        editor.drag({ x: 3200, y: 3200 }, { x: 9600, y: 12_800 });
        fillSteps();
        expect(editor.getPoints()).toEqual(editor.onChange.mock.lastCall?.[0]);
        expect(editor.getPoints()).toHaveLength(11);
    });
});
