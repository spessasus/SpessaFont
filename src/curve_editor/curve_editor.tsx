import { type ReactNode, useRef, useState } from "react";
import "./curve_editor.css";
import "./curve_editor_phone.css";
import { useKeptFocus } from "../hooks/use_kept_focus.ts";
import { useLayout } from "../layout/layout_context.ts";
import type { CurvePoint } from "./curve_points.ts";
import type { CurveSnap } from "./curve_snap.ts";
import { CurveGraph } from "./curve_graph.tsx";
import { CurveModes } from "./curve_modes.tsx";
import { PointFields } from "./point_fields.tsx";
import { CurveToolsPanel } from "./curve_tools_panel.tsx";
import type { CurveEditMode } from "./use_curve_drag.ts";
import { useCurveEditing } from "./use_curve_editing.ts";

interface CurveEditorProps {
    /**
     * The custom curve, undefined for a standard one.
     */
    curveId: number | undefined;
    /**
     * The curve the way the source reads it, from its lowest to its highest input.
     */
    points: readonly CurvePoint[];
    isBipolar: boolean;
    /**
     * The name and where the curve is used, above the tools.
     */
    children: ReactNode;
    /**
     * Receives the new points. Quick steps (a held arrow key) make one undo step together.
     */
    onChange: (points: readonly CurvePoint[], stepId?: number) => void;
}

/**
 * The graph and the tools of a curve. It only knows the points, so it edits a modulator's curve
 * and one of the overview's list the same way.
 */
export function CurveEditor({
    curveId,
    points: storedPoints,
    isBipolar,
    children,
    onChange
}: CurveEditorProps) {
    const layout = useLayout();
    const rootRef = useRef<HTMLDivElement>(null);
    const focusHandlers = useKeptFocus(() =>
        rootRef.current?.querySelector<HTMLElement>("[role=application]")
    );
    const [mode, setMode] = useState<CurveEditMode>("points");
    const [snap, setSnap] = useState<CurveSnap>("values");
    const {
        points,
        selection,
        part,
        isWhole,
        select,
        selectNext,
        changeOwner,
        startChange,
        previewChange,
        commitChange,
        cancelChange,
        move,
        step,
        deleteSelected,
        handleKeyDown,
        applyTool,
        replace
    } = useCurveEditing(curveId, storedPoints, isBipolar, onChange);

    const pointFields = (
        <PointFields
            points={points}
            isBipolar={isBipolar}
            selection={selection}
            mode={mode}
            onSelectNext={selectNext}
            onMove={move}
            onStep={step}
            onDelete={deleteSelected}
        />
    );

    return (
        <div className="curve_editor" ref={rootRef} {...focusHandlers}>
            <div className="curve_editor_main">
                <CurveModes
                    mode={mode}
                    snap={snap}
                    onModeChange={setMode}
                    onSnapChange={setSnap}
                />
                <CurveGraph
                    points={points}
                    isBipolar={isBipolar}
                    selection={selection}
                    mode={mode}
                    snap={snap}
                    onSelect={select}
                    changeOwner={changeOwner}
                    onStart={startChange}
                    onPreview={previewChange}
                    onCommit={commitChange}
                    onCancel={cancelChange}
                    onKeyDown={handleKeyDown}
                />
                {layout === "phone" ? null : pointFields}
            </div>
            <div className="curve_editor_side">
                {/* Here it can grow without the graph changing its size during a drag */}
                {layout === "phone" ? pointFields : null}
                {children}
                <CurveToolsPanel
                    points={storedPoints}
                    isBipolar={isBipolar}
                    part={part}
                    isWhole={isWhole}
                    isSliding={changeOwner === "slider"}
                    onSlide={(next) => startChange("slider", next)}
                    onSlideCancel={() => cancelChange("slider")}
                    onApply={applyTool}
                    onReplace={replace}
                />
            </div>
        </div>
    );
}
