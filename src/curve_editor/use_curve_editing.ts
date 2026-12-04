import type * as React from "react";
import { useState } from "react";
import {
    type CurvePoint,
    inputToX,
    isSamePoints,
    outputToY,
    xToInput,
    yToOutput
} from "./curve_points.ts";
import {
    deletePoints,
    isEndPoint,
    movePoints,
    type PointSelection
} from "./curve_edit.ts";
import type { CurvePart, ToolResult } from "./curve_tools.ts";
import { getObjectId } from "../utils/object_id.ts";

/**
 * What makes a change: a pointer on the graph, by its id, or the slider of the shapes.
 */
export type ChangeOwner = number | "slider";

/**
 * A change that is shown but not stored yet.
 */
interface CurveChange {
    readonly owner: ChangeOwner;
    readonly points: readonly CurvePoint[];
    /**
     * The curve and its stored points when the change started.
     */
    readonly curveId: number | undefined;
    readonly base: readonly CurvePoint[];
}

const NO_POINTS: PointSelection = new Set();
const NOTHING_SELECTED = { selection: NO_POINTS, pointCount: 0 };
/**
 * How many MIDI values or percent an arrow key moves the points with Shift held.
 */
const LARGE_STEP = 10;

/**
 * Goes to a whole value, the next one first, so no step skips a value.
 */
function stepWhole(value: number, by: number) {
    return (by > 0 ? Math.floor(value) : Math.ceil(value)) + by;
}

function getRange({ first, last }: CurvePart) {
    const range = new Set<number>();
    for (let i = first; i <= last; i++) {
        range.add(i);
    }
    return range;
}

/**
 * The selection of the curve editor, the change in progress and the edits, which commit once.
 * @param curveId the custom curve, undefined for a standard one
 * @param storedPoints the curve without a change in progress
 * @param isBipolar whether the output goes from -100% to 100%
 * @param onChange receives the new points. Quick steps with the same id make one undo step
 * together
 */
export function useCurveEditing(
    curveId: number | undefined,
    storedPoints: readonly CurvePoint[],
    isBipolar: boolean,
    onChange: (points: readonly CurvePoint[], stepId?: number) => void
) {
    // Any other edit ends it, so there is nothing left to store when its pointer goes up
    const [change, setChange] = useState<CurveChange | null>(null);
    // The selected indexes mean other points once there are more or fewer of them, which an
    // undo can do too
    const [selected, setSelected] = useState(NOTHING_SELECTED);
    // An undo that leaves the points alone (of a new name) does not end the change. That is fine,
    // as the change still starts from the stored points
    const isChangeCurrent =
        change !== null &&
        change.curveId === curveId &&
        isSamePoints(change.base, storedPoints);
    if (change && !isChangeCurrent) {
        // An undo in the middle of the change ends it, and a redo must not bring it back
        setChange(null);
    }
    const isSelectionLost =
        !isChangeCurrent &&
        (selected.pointCount !== storedPoints.length ||
            // Made with a new point that was never stored
            (change !== null && selected.pointCount !== change.base.length));
    if (isSelectionLost && selected !== NOTHING_SELECTED) {
        // The next undo can bring back the old number of points, but not the same ones. So after
        // an undo of a tool on the selected part, the next one changes the whole curve. That is
        // fine, as another shape replaces the last one without an undo
        setSelected(NOTHING_SELECTED);
    }
    const changeOwner = isChangeCurrent ? change.owner : null;
    const points = isChangeCurrent ? change.points : storedPoints;
    const getSelection = ({ length }: readonly CurvePoint[]) =>
        selected.pointCount === length ? selected.selection : NO_POINTS;
    const selection = getSelection(points);
    const select = (next: PointSelection, pointCount = points.length) =>
        setSelected({ selection: next, pointCount });

    const commit = (next: readonly CurvePoint[], isStep = false) => {
        setChange(null);
        if (!isSamePoints(next, storedPoints)) {
            // Steps of other points get an undo step of their own
            onChange(next, isStep ? getObjectId(selection) : undefined);
        }
    };

    const move = (by: CurvePoint, isStep: boolean) =>
        commit(movePoints(points, selection, by), isStep);

    const deleteSelected = () => {
        const next = deletePoints(points, selection);
        select(NO_POINTS);
        commit(next);
    };

    /**
     * Moves the selected points by whole MIDI values and percent, counted from the first one.
     */
    const step = (inputs: number, percent: number) => {
        const indexes = [...selection].sort((a, b) => a - b);
        const first =
            indexes.find((i) => !isEndPoint(points, i)) ?? indexes.at(0);
        if (first === undefined) {
            return;
        }
        const { x, y } = points[first];
        const input = stepWhole(xToInput(x), inputs);
        const output = stepWhole(yToOutput(y, isBipolar), percent);
        move(
            {
                x: inputs === 0 ? 0 : inputToX(input) - x,
                y: percent === 0 ? 0 : outputToY(output, isBipolar) - y
            },
            true
        );
    };

    /**
     * Selects the point before or after the selected ones.
     */
    const selectNext = (direction: 1 | -1) => {
        const last = points.length - 1;
        let next = direction === 1 ? 0 : last;
        if (selection.size > 0) {
            next =
                direction === 1
                    ? Math.max(...selection) + 1
                    : Math.min(...selection) - 1;
        }
        const index = Math.max(0, Math.min(last, next));
        select(new Set([index]));
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        // Alt with the arrows goes back and forward between the elements
        if (e.altKey) {
            return;
        }
        const amount = e.shiftKey ? LARGE_STEP : 1;
        switch (e.key) {
            case "ArrowLeft": {
                step(-amount, 0);
                break;
            }

            case "ArrowRight": {
                step(amount, 0);
                break;
            }

            case "ArrowDown": {
                step(0, -amount);
                break;
            }

            case "ArrowUp": {
                step(0, amount);
                break;
            }

            case "PageUp": {
                selectNext(-1);
                break;
            }

            case "PageDown": {
                selectNext(1);
                break;
            }

            case "Delete":
            case "Backspace": {
                deleteSelected();
                break;
            }

            case "Escape": {
                select(NO_POINTS);
                break;
            }

            default: {
                if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "a") {
                    return;
                }
                select(getRange({ first: 0, last: points.length - 1 }));
            }
        }
        e.preventDefault();
    };

    // Of the stored points, as a slider's preview can have more or fewer. One selected point is
    // a place, not a part to fill
    const storedSelection = getSelection(storedPoints);
    const hasPart = storedSelection.size > 1;
    const part = hasPart
        ? {
              first: Math.min(...storedSelection),
              last: Math.max(...storedSelection)
          }
        : { first: 0, last: storedPoints.length - 1 };

    return {
        /**
         * The points to show, with a change in progress in them.
         */
        points,
        changeOwner,
        /**
         * Starts a change or goes on with it, unless another one is in progress.
         */
        startChange: (owner: ChangeOwner, next = storedPoints) =>
            setChange((current) =>
                current && current.owner !== owner
                    ? current
                    : { owner, points: next, curveId, base: storedPoints }
            ),
        /**
         * Shows the next points of a change that still goes on.
         */
        previewChange: (owner: ChangeOwner, next: readonly CurvePoint[]) =>
            setChange((current) =>
                current?.owner === owner
                    ? { ...current, points: next }
                    : current
            ),
        /**
         * Stores the points of a change that still goes on.
         */
        commitChange: (owner: ChangeOwner, next: readonly CurvePoint[]) => {
            if (changeOwner === owner) {
                commit(next);
            }
        },
        cancelChange: (owner: ChangeOwner) =>
            setChange((current) => (current?.owner === owner ? null : current)),
        selection,
        /**
         * What the tools change, the whole curve unless several points are selected.
         */
        part,
        isWhole: !hasPart,
        select,
        selectNext,
        move,
        step,
        deleteSelected,
        handleKeyDown,
        applyTool: (result: ToolResult) => {
            // A single selected index can be another point now
            select(
                hasPart ? getRange(result.part) : NO_POINTS,
                result.points.length
            );
            commit(result.points);
        },
        replace: (next: readonly CurvePoint[]) => {
            select(NO_POINTS);
            commit(next);
        }
    };
}
