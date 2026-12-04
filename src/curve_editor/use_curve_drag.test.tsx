// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CURVE_RANGE, type CurvePoint, inputToX } from "./curve_points.ts";
import type { PointSelection } from "./curve_edit.ts";
import type { CurveSnap } from "./curve_snap.ts";
import type { CurveEditMode } from "./use_curve_drag.ts";
import { CurveGraph } from "./curve_graph.tsx";
import { useCurveEditing } from "./use_curve_editing.ts";

const START = { x: 0, y: 0 };
const LOW = { x: 4096, y: 4096 };
const HIGH = { x: 8192, y: 12_288 };
const MIDDLE = { x: 12_288, y: 8192 };
const END = { x: CURVE_RANGE, y: CURVE_RANGE };
const POINTS: readonly CurvePoint[] = [START, LOW, HIGH, MIDDLE, END];

// The graph is 512 pixels wide and high and does not start at the corner of the page
const PIXEL = CURVE_RANGE / 512;
const LEFT = 100;
const TOP = 50;

const setPointerCapture = vi.fn();

beforeEach(() => {
    setPointerCapture.mockClear();
    // jsdom has no pointer capture and no layout
    Object.defineProperty(Element.prototype, "setPointerCapture", {
        value: setPointerCapture,
        configurable: true
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
        new DOMRect(LEFT, TOP, 512, 512)
    );
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

/**
 * The pointer event of a place on the graph.
 */
function at({ x, y }: CurvePoint, init: PointerEventInit = {}) {
    return {
        pointerId: 1,
        pointerType: "mouse",
        clientX: LEFT + x / PIXEL,
        clientY: TOP + (CURVE_RANGE - y) / PIXEL,
        ...init
    };
}

interface GraphOptions {
    mode?: CurveEditMode;
    snap?: CurveSnap;
    selection?: PointSelection;
}

function renderGraph({
    mode = "points",
    snap = "off",
    selection: initialSelection = new Set()
}: GraphOptions = {}) {
    const onCommit = vi.fn<(points: readonly CurvePoint[]) => void>();
    const onPreview = vi.fn<(points: readonly CurvePoint[]) => void>();
    const onSelect =
        vi.fn<(selection: PointSelection, pointCount: number) => void>();
    const onKeyDown = vi.fn();

    // Without the second argument, which says whether the change is a key step
    const handleChange = (points: readonly CurvePoint[]) => onCommit(points);
    const Graph = () => {
        const {
            points,
            changeOwner,
            startChange,
            previewChange,
            commitChange,
            cancelChange
        } = useCurveEditing(undefined, POINTS, false, handleChange);
        const [selection, setSelection] = useState(initialSelection);
        return (
            <CurveGraph
                points={points}
                isBipolar={false}
                selection={selection}
                mode={mode}
                snap={snap}
                onSelect={(next, pointCount) => {
                    setSelection(next);
                    onSelect(next, pointCount);
                }}
                changeOwner={changeOwner}
                onStart={(pointerId, next) => {
                    startChange(pointerId, next);
                    if (next && next !== POINTS) {
                        onPreview(next);
                    }
                }}
                onPreview={(pointerId, next) => {
                    previewChange(pointerId, next);
                    onPreview(next);
                }}
                onCommit={commitChange}
                onCancel={cancelChange}
                onKeyDown={onKeyDown}
            />
        );
    };

    render(<Graph />);
    const plot = screen.getByRole("application");
    return {
        plot,
        onCommit,
        onPreview,
        onSelect,
        onKeyDown,
        getLine: () =>
            plot.querySelector(".curve_graph_line")?.getAttribute("points"),
        press: (place: CurvePoint, init?: PointerEventInit) =>
            fireEvent.pointerDown(plot, at(place, init)),
        move: (place: CurvePoint, init?: PointerEventInit) =>
            fireEvent.pointerMove(plot, at(place, init)),
        /**
         * Lifts the pointer, which takes its capture away like in a browser.
         */
        release: (place: CurvePoint, init?: PointerEventInit) => {
            fireEvent.pointerUp(plot, at(place, init));
            fireEvent.lostPointerCapture(plot, at(place, init));
        }
    };
}

describe("adding a point", () => {
    it("adds one where an empty place is pressed and drags it", () => {
        const graph = renderGraph();
        const pressed = { x: 6400, y: 1600 };
        const target = { x: 7040, y: 3200 };
        graph.press(pressed);
        expect(graph.onPreview).toHaveBeenLastCalledWith(
            POINTS.toSpliced(2, 0, pressed)
        );
        expect(graph.onSelect).toHaveBeenLastCalledWith(new Set([2]), 6);
        graph.move({ x: 6720, y: 2400 });
        graph.move(target);
        const moved = POINTS.toSpliced(2, 0, target);
        expect(graph.onPreview).toHaveBeenLastCalledWith(moved);
        expect(graph.onCommit).not.toHaveBeenCalled();
        graph.release(target);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(moved);
    });

    it("adds one with a press that does not move", () => {
        const graph = renderGraph();
        const pressed = { x: 6400, y: 1600 };
        graph.press(pressed);
        graph.release(pressed);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.toSpliced(2, 0, pressed)
        );
    });

    it("snaps the new point", () => {
        const graph = renderGraph({ snap: "grid" });
        const pressed = { x: 6400, y: 1600 };
        graph.press(pressed);
        graph.release(pressed);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.toSpliced(2, 0, { x: inputToX(48), y: 2048 })
        );
    });
});

it("leaves a new point where the click was when it slips", () => {
    const graph = renderGraph();
    const place = { x: 4096, y: 512 };
    graph.press(place);
    graph.move({ x: place.x + 64, y: place.y });
    graph.release({ x: place.x + 64, y: place.y });
    const [[committed]] = graph.onCommit.mock.calls;
    expect(committed).toContainEqual(place);
    expect(committed).toHaveLength(POINTS.length + 1);
});

describe("dragging a point", () => {
    it("shows every move and commits once on release", () => {
        const graph = renderGraph();
        const target = { x: 5120, y: 6400 };
        const moved = POINTS.with(1, target);
        graph.press(LOW);
        expect(setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
        graph.move({ x: 4800, y: 4800 });
        expect(graph.onPreview).toHaveBeenLastCalledWith(
            POINTS.with(1, { x: 4800, y: 4800 })
        );
        graph.move(target);
        expect(graph.onPreview).toHaveBeenLastCalledWith(moved);
        expect(graph.onCommit).not.toHaveBeenCalled();
        graph.release(target);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(moved);
        // Without a press, a move means nothing
        graph.onPreview.mockClear();
        graph.move(LOW);
        graph.release(LOW);
        expect(graph.onPreview).not.toHaveBeenCalled();
        expect(graph.onCommit).toHaveBeenCalledOnce();
    });

    it("keeps the distance between the pointer and the point", () => {
        const graph = renderGraph();
        // 5 pixels beside the point, which is close enough to take it
        graph.press({ x: LOW.x + 5 * PIXEL, y: LOW.y });
        const place = { x: LOW.x + 15 * PIXEL, y: LOW.y };
        graph.move(place);
        graph.release(place);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, { x: LOW.x + 10 * PIXEL, y: LOW.y })
        );
    });

    it("only selects the point when it is clicked", () => {
        const graph = renderGraph();
        graph.press(LOW);
        // A hand shakes
        const shaken = { x: LOW.x + PIXEL, y: LOW.y - PIXEL };
        graph.move(shaken);
        graph.release(shaken);
        expect(graph.onSelect).toHaveBeenCalledExactlyOnceWith(new Set([1]), 5);
        expect(graph.onPreview).not.toHaveBeenCalled();
        expect(graph.onCommit).not.toHaveBeenCalled();
    });

    it("takes a point from farther away with a finger than with a mouse", () => {
        const beside = { x: LOW.x + 20 * PIXEL, y: LOW.y };
        const graph = renderGraph();
        graph.press(beside, { pointerType: "touch" });
        expect(graph.onSelect).toHaveBeenLastCalledWith(new Set([1]), 5);
        cleanup();
        const other = renderGraph();
        other.press(beside);
        expect(other.onSelect).toHaveBeenLastCalledWith(new Set([2]), 6);
    });

    it("moves the ends only up and down", () => {
        const graph = renderGraph();
        const inside = { x: 1600, y: 3200 };
        graph.press(START);
        graph.move(inside);
        graph.release(inside);
        expect(graph.onCommit).toHaveBeenLastCalledWith(
            POINTS.with(0, { x: 0, y: 3200 })
        );
        cleanup();
        const other = renderGraph({ snap: "grid" });
        other.press(END);
        other.move(MIDDLE);
        other.release(MIDDLE);
        expect(other.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(4, { x: CURVE_RANGE, y: MIDDLE.y })
        );
    });

    it("stops the point at its neighbors and at the edges", () => {
        const graph = renderGraph();
        graph.press(HIGH);
        graph.move({ x: CURVE_RANGE, y: 6400 });
        expect(graph.onPreview).toHaveBeenLastCalledWith(
            POINTS.with(2, { x: MIDDLE.x, y: 6400 })
        );
        // Out of the graph, at the bottom left
        const outside = { x: -3200, y: -3200 };
        graph.move(outside);
        graph.release(outside);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(2, { x: LOW.x, y: 0 })
        );
    });

    it("snaps to whole MIDI values and percent", () => {
        const graph = renderGraph({ snap: "values" });
        // A MIDI value of 37.5 and 30.5%
        const place = { x: 4800, y: 4992 };
        graph.press(LOW);
        graph.move(place);
        graph.release(place);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, { x: inputToX(38), y: 4915 })
        );
    });

    it("snaps to the grid lines", () => {
        const graph = renderGraph({ snap: "grid" });
        const place = { x: 5440, y: 7040 };
        graph.press(LOW);
        graph.move(place);
        graph.release(place);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, { x: inputToX(48), y: 6144 })
        );
    });

    it("moves the selected points together", () => {
        const graph = renderGraph({ selection: new Set([1, 2]) });
        const by = { x: 1600, y: 3200 };
        const place = { x: HIGH.x + by.x, y: HIGH.y + by.y };
        graph.press(HIGH);
        graph.move(place);
        graph.release(place);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith([
            START,
            { x: LOW.x + by.x, y: LOW.y + by.y },
            place,
            MIDDLE,
            END
        ]);
    });

    it("keeps the distances when one of the selected points is stopped", () => {
        const graph = renderGraph({
            snap: "values",
            selection: new Set([1, 2])
        });
        const outside = { x: CURVE_RANGE + 3200, y: CURVE_RANGE + 3200 };
        graph.press(LOW);
        graph.move(outside);
        graph.release(outside);
        // The higher one reaches the top and the next point first
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith([
            START,
            { x: LOW.x + 4096, y: LOW.y + 4096 },
            { x: MIDDLE.x, y: CURVE_RANGE },
            MIDDLE,
            END
        ]);
    });

    it("drags only the pressed point when it is not selected", () => {
        const graph = renderGraph({ selection: new Set([1, 2]) });
        const place = { x: MIDDLE.x, y: 3200 };
        graph.press(MIDDLE);
        graph.move(place);
        graph.release(place);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(3, place)
        );
    });
});

describe("a drag that does not end well", () => {
    const place = { x: 5120, y: 6400 };
    const CANCELS = [
        [
            "pointercancel",
            (plot: HTMLElement) => fireEvent.pointerCancel(plot, at(place))
        ],
        [
            "a lost capture",
            (plot: HTMLElement) => fireEvent.lostPointerCapture(plot, at(place))
        ],
        [
            "Escape",
            (plot: HTMLElement) => fireEvent.keyDown(plot, { key: "Escape" })
        ]
    ] as const;

    it.each(CANCELS)("changes nothing after %s", (_, cancel) => {
        for (const pressed of [LOW, { x: 6400, y: 1600 }]) {
            const graph = renderGraph();
            const line = graph.getLine();
            graph.press(pressed);
            graph.move(place);
            expect(graph.getLine()).not.toBe(line);
            cancel(graph.plot);
            expect(graph.getLine()).toBe(line);
            graph.onPreview.mockClear();
            graph.move(HIGH);
            graph.release(HIGH);
            expect(graph.onPreview).not.toHaveBeenCalled();
            expect(graph.onCommit).not.toHaveBeenCalled();
            // The key ends the drag and not the selection
            expect(graph.onKeyDown).not.toHaveBeenCalled();
            cleanup();
        }
    });

    it.each(CANCELS)("draws nothing after %s", (_, cancel) => {
        const graph = renderGraph({ mode: "draw" });
        graph.press(LOW);
        graph.move(place);
        cancel(graph.plot);
        graph.release(place);
        expect(graph.onCommit).not.toHaveBeenCalled();
        expect(graph.plot.querySelector(".curve_graph_stroke")).toBeNull();
    });
});

describe("other buttons and fingers", () => {
    it("does nothing on a right or middle click", () => {
        for (const mode of ["points", "draw", "select"] as const) {
            const graph = renderGraph({ mode });
            for (const button of [1, 2]) {
                graph.press(LOW, { button });
                graph.move(HIGH, { button: -1 });
                graph.release(HIGH, { button });
                graph.press({ x: 6400, y: 1600 }, { button });
                graph.release({ x: 6400, y: 1600 }, { button });
            }
            expect(graph.onSelect).not.toHaveBeenCalled();
            expect(graph.onPreview).not.toHaveBeenCalled();
            expect(graph.onCommit).not.toHaveBeenCalled();
            cleanup();
        }
    });

    const FIRST = { pointerId: 1, pointerType: "touch" };
    const SECOND = { pointerId: 2, pointerType: "touch" };
    const target = { x: 5120, y: 6400 };

    it("ignores a second finger during a drag", () => {
        const graph = renderGraph();
        graph.press(LOW, FIRST);
        graph.move({ x: 4800, y: 4800 }, FIRST);
        graph.onPreview.mockClear();
        graph.press(MIDDLE, SECOND);
        graph.move({ x: 12_800, y: 3200 }, SECOND);
        fireEvent.pointerUp(graph.plot, at(MIDDLE, SECOND));
        expect(graph.onPreview).not.toHaveBeenCalled();
        expect(graph.onCommit).not.toHaveBeenCalled();
        graph.move(target, FIRST);
        graph.release(target, FIRST);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, target)
        );
    });

    // The browser captures every finger by itself, so lifting the second one raises a
    // lostpointercapture on the graph too
    it("goes on with the drag when a second finger is lifted", () => {
        const graph = renderGraph();
        graph.press(LOW, FIRST);
        graph.move({ x: 4800, y: 4800 }, FIRST);
        graph.press(MIDDLE, SECOND);
        graph.release(MIDDLE, SECOND);
        graph.move(target, FIRST);
        graph.release(target, FIRST);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, target)
        );
    });

    // The same for a palm, which the browser takes back with a pointercancel
    it("goes on with the drag when another touch is canceled", () => {
        const graph = renderGraph();
        graph.press(LOW, FIRST);
        graph.move({ x: 4800, y: 4800 }, FIRST);
        graph.press(MIDDLE, SECOND);
        fireEvent.pointerCancel(graph.plot, at(MIDDLE, SECOND));
        graph.move(target, FIRST);
        graph.release(target, FIRST);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, target)
        );
    });
});

describe("draw mode", () => {
    it("replaces the part under the line with one commit", () => {
        const graph = renderGraph({ mode: "draw" });
        // Over a point, which a press takes in the other modes
        graph.press(LOW);
        graph.move({ x: 6400, y: 4096 });
        expect(
            graph.plot
                .querySelector(".curve_graph_stroke")
                ?.getAttribute("points")
        ).toBe("4096,12288 6400,12288 6400,12288");
        graph.move({ x: 9600, y: 4096 });
        expect(graph.onPreview).not.toHaveBeenCalled();
        expect(graph.onCommit).not.toHaveBeenCalled();
        graph.release({ x: 9600, y: 4096 });
        expect(graph.onCommit).toHaveBeenCalledOnce();
        const drawn = graph.onCommit.mock.lastCall?.[0] ?? [];
        expect(drawn).not.toContainEqual(HIGH);
        expect(drawn).toContainEqual(LOW);
        expect(drawn).toContainEqual({ x: 9600, y: 4096 });
        expect(drawn.slice(-2)).toEqual([MIDDLE, END]);
        expect(graph.plot.querySelector(".curve_graph_stroke")).toBeNull();
    });

    it("sets the output at the start with a line straight up", () => {
        const graph = renderGraph({ mode: "draw" });
        graph.press({ x: 0, y: 1600 });
        graph.move({ x: 0, y: 9600 });
        graph.release({ x: 0, y: 9600 });
        const drawn = graph.onCommit.mock.lastCall?.[0] ?? [];
        expect(drawn[0]).toEqual({ x: 0, y: 9600 });
        expect(drawn.slice(-4)).toEqual(POINTS.slice(1));
    });

    it("draws no line with a click that slips", () => {
        const graph = renderGraph({ mode: "draw" });
        // Two pixels
        graph.press({ x: 6400, y: 1600 });
        graph.move({ x: 6464, y: 1600 });
        graph.release({ x: 6464, y: 1600 });
        expect(graph.onCommit).not.toHaveBeenCalled();
    });

    it("draws no line with a click", () => {
        const graph = renderGraph({ mode: "draw" });
        graph.press({ x: 6400, y: 1600 });
        graph.release({ x: 6400, y: 1600 });
        expect(graph.onCommit).not.toHaveBeenCalled();
    });
});

describe("selecting", () => {
    const CORNER = { x: 3200, y: 2560 };
    const OTHER_CORNER = { x: 8960, y: 13_440 };

    it("selects the points in a box in select mode", () => {
        const graph = renderGraph({ mode: "select", selection: new Set([3]) });
        graph.press(CORNER);
        graph.move(OTHER_CORNER);
        const box = graph.plot.querySelector(".curve_graph_box");
        expect(box?.getAttribute("width")).toBe("5760");
        expect(box?.getAttribute("height")).toBe("10880");
        graph.release(OTHER_CORNER);
        expect(graph.onSelect).toHaveBeenCalledExactlyOnceWith(
            new Set([1, 2]),
            5
        );
        expect(graph.plot.querySelector(".curve_graph_box")).toBeNull();
        expect(graph.onCommit).not.toHaveBeenCalled();
    });

    it("adds the box to the selection with Shift, in points mode too", () => {
        for (const mode of ["select", "points"] as const) {
            const graph = renderGraph({ mode, selection: new Set([3]) });
            const shift = { shiftKey: true };
            graph.press(OTHER_CORNER, shift);
            graph.move(CORNER, shift);
            graph.release(CORNER, shift);
            expect(graph.onSelect).toHaveBeenCalledExactlyOnceWith(
                new Set([1, 2, 3]),
                5
            );
            expect(graph.onCommit).not.toHaveBeenCalled();
            cleanup();
        }
    });

    it("adds the box when Shift is released before the button", () => {
        const graph = renderGraph({ selection: new Set([3]) });
        graph.press(OTHER_CORNER, { shiftKey: true });
        graph.move(CORNER);
        graph.release(CORNER);
        expect(graph.onSelect).toHaveBeenCalledExactlyOnceWith(
            new Set([1, 2, 3]),
            5
        );
    });

    it("clears the selection with a click on an empty place", () => {
        const graph = renderGraph({ mode: "select", selection: new Set([3]) });
        graph.press(CORNER);
        graph.release(CORNER);
        expect(graph.onSelect).toHaveBeenCalledExactlyOnceWith(new Set(), 5);
    });

    it("selects only the point that is clicked out of several", () => {
        const graph = renderGraph({ selection: new Set([1, 2, 3]) });
        graph.press(HIGH);
        // All of them, as the press can start a drag
        expect(graph.onSelect).toHaveBeenLastCalledWith(new Set([1, 2, 3]), 5);
        graph.release(HIGH);
        expect(graph.onSelect).toHaveBeenLastCalledWith(new Set([2]), 5);
        expect(graph.onCommit).not.toHaveBeenCalled();
    });

    it("drags a point in select mode", () => {
        const graph = renderGraph({ mode: "select" });
        const target = { x: 5120, y: 6400 };
        graph.press(LOW);
        graph.move(target);
        graph.release(target);
        expect(graph.onCommit).toHaveBeenCalledExactlyOnceWith(
            POINTS.with(1, target)
        );
    });

    it("adds and removes single points with Shift or Ctrl", () => {
        const graph = renderGraph({ selection: new Set([1]) });
        graph.press(HIGH, { shiftKey: true });
        expect(graph.onSelect).toHaveBeenLastCalledWith(new Set([1, 2]), 5);
        // The button still held drags nothing
        graph.move(MIDDLE, { shiftKey: true });
        graph.release(MIDDLE, { shiftKey: true });
        graph.press(LOW, { ctrlKey: true });
        graph.release(LOW, { ctrlKey: true });
        expect(graph.onSelect).toHaveBeenLastCalledWith(new Set([2]), 5);
        expect(graph.onPreview).not.toHaveBeenCalled();
        expect(graph.onCommit).not.toHaveBeenCalled();
    });
});

it("keeps the height of the graph during every kind of drag", () => {
    for (const mode of ["points", "draw", "select"] as const) {
        const graph = renderGraph({ mode });
        const getHeight = () =>
            graph.plot.parentElement?.style.getPropertyValue("--plot-height");
        const { height } = graph.plot.getBoundingClientRect();
        expect(getHeight()).toBe("");
        graph.press(MIDDLE);
        expect(getHeight()).toBe(`${height}px`);
        graph.release(MIDDLE);
        expect(getHeight()).toBe("");
        cleanup();
    }
});

describe("the readout", () => {
    it("only shows while a point moves", () => {
        const graph = renderGraph();
        const getReadout = () =>
            graph.plot.querySelector(".curve_graph_readout");
        graph.press(LOW);
        expect(getReadout()).toBeNull();
        graph.move({ x: 4096, y: 0 });
        expect(getReadout()).not.toBeNull();
        graph.release({ x: 4096, y: 0 });
        expect(getReadout()).toBeNull();
    });
});
