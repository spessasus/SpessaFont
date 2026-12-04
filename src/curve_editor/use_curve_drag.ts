import type * as React from "react";
import { useRef, useState } from "react";
import { takeFocus } from "../utils/take_focus.ts";
import { CURVE_RANGE, type CurvePoint } from "./curve_points.ts";
import { type CurveSnap, snapPoint } from "./curve_snap.ts";
import {
    addPoint,
    findPoint,
    getPointsInBox,
    movePoints,
    type PointSelection
} from "./curve_edit.ts";
import {
    applyStroke,
    type CurveStroke,
    extendStroke,
    startStroke
} from "./curve_stroke.ts";
import type { ChangeOwner } from "./use_curve_editing.ts";

/**
 * What a press on the graph does.
 */
export type CurveEditMode = "points" | "draw" | "select";

/**
 * How close to a point a press takes it, in pixels.
 */
const MOUSE_RADIUS = 10;
const TOUCH_RADIUS = 24;
/**
 * A press that moves less than this many pixels is a click.
 */
const DRAG_THRESHOLD = 3;

interface MoveDrag {
    readonly kind: "move";
    /**
     * The points when the drag started, with the new one.
     */
    readonly start: readonly CurvePoint[];
    readonly isNew: boolean;
    /**
     * The point under the pointer. The others of the selection move along.
     */
    readonly grabbed: number;
    readonly selection: PointSelection;
}

interface DrawDrag {
    readonly kind: "draw";
    readonly stroke: CurveStroke;
}

interface BoxDrag {
    readonly kind: "box";
    readonly end: CurvePoint;
    /**
     * What was selected before and stays so, none without a selection key.
     */
    readonly kept: PointSelection;
}

interface DragPress {
    readonly pointerId: number;
    /**
     * Where the press was.
     */
    readonly place: CurvePoint;
    /**
     * False while the press is still a click.
     */
    readonly isMoving: boolean;
    /**
     * The graph keeps this height until the drag ends. A press closes the soft keyboard, and a
     * graph that grows would put another place under the finger.
     */
    readonly plotHeight: number;
}

const getPress = (e: React.PointerEvent): DragPress => ({
    pointerId: e.pointerId,
    place: getPointer(e).place,
    isMoving: false,
    plotHeight: e.currentTarget.getBoundingClientRect().height
});

/**
 * Where the pointer is, in the units of the points, and how many pixels a unit takes.
 */
function getPointer(e: React.PointerEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    return {
        place: {
            x: ((e.clientX - box.left) / box.width) * CURVE_RANGE,
            y: (1 - (e.clientY - box.top) / box.height) * CURVE_RANGE
        },
        pixels: {
            x: box.width / CURVE_RANGE,
            y: box.height / CURVE_RANGE
        }
    };
}

const isSelectionKey = (e: React.PointerEvent) =>
    e.shiftKey || e.ctrlKey || e.metaKey;

function isPastThreshold(from: CurvePoint, e: React.PointerEvent) {
    const { place, pixels } = getPointer(e);
    const distance = Math.hypot(
        (place.x - from.x) * pixels.x,
        (place.y - from.y) * pixels.y
    );
    return distance >= DRAG_THRESHOLD;
}

interface CurveDragOptions {
    /**
     * The points as shown, with a drag in progress in them.
     */
    points: readonly CurvePoint[];
    isBipolar: boolean;
    selection: PointSelection;
    mode: CurveEditMode;
    snap: CurveSnap;
    onSelect: (selection: PointSelection, pointCount: number) => void;
    /**
     * What makes the change in progress. One pointer at a time edits the curve, another finger
     * does nothing.
     */
    changeOwner: ChangeOwner | null;
    onStart: (pointerId: number, points?: readonly CurvePoint[]) => void;
    onPreview: (pointerId: number, points: readonly CurvePoint[]) => void;
    onCommit: (pointerId: number, points: readonly CurvePoint[]) => void;
    onCancel: (pointerId: number) => void;
}

/**
 * The graph's pointer gestures: dragging points, adding them, drawing and selecting in a box.
 */
export function useCurveDrag({
    points,
    isBipolar,
    selection,
    mode,
    snap,
    onSelect,
    changeOwner,
    onStart,
    onPreview,
    onCommit,
    onCancel
}: CurveDragOptions) {
    type CurveDrag = (MoveDrag | DrawDrag | BoxDrag) & DragPress;
    // Several moves can come before the next render, so each reads the one before it here. It
    // only counts while its pointer makes the change
    const dragRef = useRef<CurveDrag | null>(null);
    const [shownDrag, setShownDrag] = useState<CurveDrag | null>(null);
    // The point under the pointer at the press, undefined for none
    const pressedRef = useRef<{
        readonly index: number | undefined;
        readonly pointCount: number;
    } | null>(null);
    const setDrag = (drag: CurveDrag) => {
        dragRef.current = drag;
        setShownDrag(drag);
    };

    const getMoved = (drag: MoveDrag & DragPress, place: CurvePoint) => {
        const grabbed = drag.start[drag.grabbed];
        const target = snapPoint(
            {
                x: grabbed.x + place.x - drag.place.x,
                y: grabbed.y + place.y - drag.place.y
            },
            snap,
            isBipolar
        );
        return movePoints(drag.start, drag.selection, {
            x: target.x - grabbed.x,
            y: target.y - grabbed.y
        });
    };

    const startMove = (
        e: React.PointerEvent,
        start: readonly CurvePoint[],
        grabbed: number,
        isNew: boolean
    ) => {
        const next =
            !isNew && selection.has(grabbed) ? selection : new Set([grabbed]);
        onSelect(next, start.length);
        setDrag({
            kind: "move",
            start,
            isNew,
            grabbed,
            selection: next,
            ...getPress(e)
        });
        onStart(e.pointerId, start);
    };

    const findPressed = (e: React.PointerEvent) => {
        const { place, pixels } = getPointer(e);
        return findPoint(
            points,
            place,
            pixels,
            e.pointerType === "mouse" ? MOUSE_RADIUS : TOUCH_RADIUS
        );
    };

    const handlePress = (e: React.PointerEvent<HTMLElement>) => {
        // A typed value can move the point away from the pointer
        pressedRef.current = {
            index: findPressed(e),
            pointCount: points.length
        };
        // A second finger ends a drag of the shape slider this way, which stores its value. We keep
        // that, as a click would do nothing while an arrow key is held on the slider otherwise
        takeFocus(e.currentTarget);
    };

    /**
     * The drag of this pointer, unless another edit (an undo, a key) ended it.
     */
    const getDrag = ({ pointerId }: React.PointerEvent) =>
        changeOwner === pointerId ? dragRef.current : null;

    const handlePointerDown = (e: React.PointerEvent) => {
        if (
            e.button !== 0 ||
            (changeOwner !== null && changeOwner !== e.pointerId)
        ) {
            return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        const { place, pixels } = getPointer(e);
        if (mode === "draw") {
            setDrag({
                kind: "draw",
                stroke: startStroke(snapPoint(place, "off", isBipolar)),
                ...getPress(e)
            });
            onStart(e.pointerId);
            return;
        }
        const found =
            pressedRef.current?.pointCount === points.length
                ? pressedRef.current.index
                : findPressed(e);
        if (found !== undefined && isSelectionKey(e)) {
            const next = new Set(selection);
            if (!next.delete(found)) {
                next.add(found);
            }
            onSelect(next, points.length);
            return;
        }
        if (found !== undefined) {
            startMove(e, points, found, false);
            return;
        }
        if (mode === "select" || isSelectionKey(e)) {
            setDrag({
                kind: "box",
                end: place,
                kept: isSelectionKey(e) ? selection : new Set(),
                ...getPress(e)
            });
            onStart(e.pointerId);
            return;
        }
        const target = snapPoint(place, snap, isBipolar);
        const covered = findPoint(points, target, pixels, 0);
        if (covered !== undefined) {
            // The new point would be exactly on this one, where nobody could see it
            startMove(e, points, covered, false);
            return;
        }
        const added = addPoint(points, target);
        if (added) {
            startMove(e, added.points, added.index, true);
        }
    };

    const handlePointerMove = (e: React.PointerEvent) => {
        const drag = getDrag(e);
        if (!drag || !(drag.isMoving || isPastThreshold(drag.place, e))) {
            return;
        }
        const { place } = getPointer(e);
        switch (drag.kind) {
            case "draw": {
                const to = snapPoint(place, "off", isBipolar);
                setDrag({
                    ...drag,
                    isMoving: true,
                    stroke: extendStroke(drag.stroke, to)
                });
                break;
            }

            case "box": {
                setDrag({ ...drag, isMoving: true, end: place });
                break;
            }

            case "move": {
                setDrag({ ...drag, isMoving: true });
                onPreview(e.pointerId, getMoved(drag, place));
            }
        }
    };

    const endClick = (drag: CurveDrag) => {
        if (drag.kind === "box") {
            onSelect(drag.kept, points.length);
        } else if (drag.kind === "move") {
            if (drag.selection.size > 1) {
                onSelect(new Set([drag.grabbed]), points.length);
            }
            // Stores a new point, and nothing else changed
            onCommit(drag.pointerId, drag.start);
        }
    };

    const endDrag = (drag: CurveDrag, place: CurvePoint) => {
        switch (drag.kind) {
            case "draw": {
                const drawn = applyStroke(points, drag.stroke);
                // The selected indexes can be other points now
                onSelect(new Set(), drawn.length);
                onCommit(drag.pointerId, drawn);
                break;
            }

            case "box": {
                const next = new Set(drag.kept);
                for (const i of getPointsInBox(points, drag.place, place)) {
                    next.add(i);
                }
                onSelect(next, points.length);
                break;
            }

            case "move": {
                onCommit(drag.pointerId, getMoved(drag, place));
            }
        }
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        const drag = getDrag(e);
        if (!drag) {
            return;
        }
        if (drag.isMoving) {
            endDrag(drag, getPointer(e).place);
        } else {
            endClick(drag);
        }
        // Where nothing was stored
        onCancel(e.pointerId);
    };

    const handlePointerLost = (e: React.PointerEvent) => onCancel(e.pointerId);

    return {
        drag: shownDrag?.pointerId === changeOwner ? shownDrag : null,
        handlers: {
            onPointerDownCapture: handlePress,
            onPointerDown: handlePointerDown,
            onPointerMove: handlePointerMove,
            onPointerUp: handlePointerUp,
            onPointerCancel: handlePointerLost,
            onLostPointerCapture: handlePointerLost
        }
    };
}
