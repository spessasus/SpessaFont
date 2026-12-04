import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CustomCurveView } from "../core_backend/entity_views.ts";
import { type CurvePoint, fillEnds } from "./curve_points.ts";
import { CurveDetails } from "./curve_details.tsx";
import { CurveEditor } from "./curve_editor.tsx";
import { CurveEditorLayer } from "./curve_editor_layer.tsx";
import "./list_curve_editor.css";
import "./list_curve_editor_phone.css";

interface ListCurveEditorProps {
    curve: CustomCurveView;
    useCount: number;
    onChange: (
        change: { name?: string; points?: readonly CurvePoint[] },
        mergeKey?: string
    ) => void;
    onClose: () => void;
}

/**
 * Edits a curve of the overview's list. The polarity belongs to the modulators that use the
 * curve, so here it only changes what the numbers say.
 */
export function ListCurveEditor({
    curve,
    useCount,
    onChange,
    onClose
}: ListCurveEditorProps) {
    const { t } = useTranslation();
    const [isBipolar, setIsBipolar] = useState(false);
    return (
        <CurveEditorLayer onClose={onClose}>
            <CurveEditor
                curveId={curve.id}
                points={fillEnds(curve.points)}
                isBipolar={isBipolar}
                onChange={(points, stepId) =>
                    onChange(
                        { points },
                        stepId === undefined
                            ? undefined
                            : `custom curve ${curve.id} ${stepId}`
                    )
                }
            >
                <CurveDetails
                    curve={curve}
                    useCount={useCount}
                    onRename={(name) => onChange({ name })}
                />
                <label className="curve_polarity">
                    <input
                        type="checkbox"
                        checked={isBipolar}
                        onChange={(e) => setIsBipolar(e.target.checked)}
                    />
                    <div>{t("curveEditorLocale.bipolarScale")}</div>
                </label>
            </CurveEditor>
        </CurveEditorLayer>
    );
}
