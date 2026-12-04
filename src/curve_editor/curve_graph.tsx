import type * as React from "react";
import { useTranslation } from "react-i18next";
import "./curve_graph.css";
import "./curve_graph_phone.css";
import {
    CURVE_RANGE,
    type CurvePoint,
    xToInput,
    yToOutput
} from "./curve_points.ts";
import type { CurveSnap } from "./curve_snap.ts";
import type { PointSelection } from "./curve_edit.ts";
import { CurveGrid } from "./curve_grid.tsx";
import { CurveGridLabels } from "./curve_grid_labels.tsx";
import { type CurveEditMode, useCurveDrag } from "./use_curve_drag.ts";
import type { ChangeOwner } from "./use_curve_editing.ts";

const toLine = (points: readonly CurvePoint[]) =>
    points.map(({ x, y }) => `${x},${CURVE_RANGE - y}`).join(" ");

/**
 * One path of lines with no length, which their round ends draw as dots. A curve can have
 * thousands of points, and an element for each would be slow.
 */
const toDots = (points: readonly CurvePoint[]) =>
    points.map(({ x, y }) => `M${x},${CURVE_RANGE - y}h0`).join("");

interface CurveGraphProps {
    /**
     * The points to show, with a change in progress in them.
     */
    points: readonly CurvePoint[];
    isBipolar: boolean;
    selection: PointSelection;
    mode: CurveEditMode;
    snap: CurveSnap;
    onSelect: (selection: PointSelection, pointCount: number) => void;
    changeOwner: ChangeOwner | null;
    onStart: (pointerId: number, points?: readonly CurvePoint[]) => void;
    onPreview: (pointerId: number, points: readonly CurvePoint[]) => void;
    onCommit: (pointerId: number, points: readonly CurvePoint[]) => void;
    onCancel: (pointerId: number) => void;
    onKeyDown: (e: React.KeyboardEvent) => void;
}

/**
 * The curve with its points, edited with the pointer and the keyboard.
 */
export function CurveGraph({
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
    onCancel,
    onKeyDown
}: CurveGraphProps) {
    const { t } = useTranslation();
    const { drag, handlers } = useCurveDrag({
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
    });
    const dragged =
        drag?.kind === "move" && (drag.isNew || drag.isMoving)
            ? points.at(drag.grabbed)
            : undefined;

    return (
        <div
            className="curve_graph"
            style={
                drag ? { "--plot-height": `${drag.plotHeight}px` } : undefined
            }
        >
            <CurveGridLabels isBipolar={isBipolar} />
            <div
                className="curve_graph_plot"
                data-mode={mode}
                role="application"
                tabIndex={0}
                aria-label={t("curveEditorLocale.graph")}
                {...handlers}
                onKeyDown={(e) => {
                    if (drag && e.key === "Escape") {
                        onCancel(drag.pointerId);
                        return;
                    }
                    onKeyDown(e);
                }}
            >
                <svg
                    viewBox={`0 0 ${CURVE_RANGE} ${CURVE_RANGE}`}
                    preserveAspectRatio="none"
                    aria-hidden={true}
                >
                    <CurveGrid isBipolar={isBipolar} />
                    <polyline
                        className="curve_graph_line"
                        points={toLine(points)}
                    />
                    <path className="curve_graph_dots" d={toDots(points)} />
                    <path
                        className="curve_graph_dots selected"
                        d={toDots(points.filter((_, i) => selection.has(i)))}
                    />
                    {drag?.kind === "draw" ? (
                        <polyline
                            className="curve_graph_stroke"
                            // Without a second point, nothing would be drawn
                            points={toLine([
                                ...drag.stroke.points,
                                ...drag.stroke.points.slice(-1)
                            ])}
                        />
                    ) : null}
                    {drag?.kind === "box" ? (
                        <rect
                            className="curve_graph_box"
                            x={Math.min(drag.place.x, drag.end.x)}
                            y={CURVE_RANGE - Math.max(drag.place.y, drag.end.y)}
                            width={Math.abs(drag.place.x - drag.end.x)}
                            height={Math.abs(drag.place.y - drag.end.y)}
                        />
                    ) : null}
                </svg>
                {dragged ? (
                    <div
                        className="curve_graph_readout monospaced"
                        style={{
                            "--readout-x": dragged.x / CURVE_RANGE,
                            "--readout-y": 1 - dragged.y / CURVE_RANGE
                        }}
                    >
                        {t("curveEditorLocale.readout", {
                            input: xToInput(dragged.x),
                            output: yToOutput(dragged.y, isBipolar)
                        })}
                    </div>
                ) : null}
            </div>
        </div>
    );
}
