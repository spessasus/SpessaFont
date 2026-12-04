import { useTranslation } from "react-i18next";
import { SegmentedControl } from "../fancy_inputs/segmented_control/segmented_control.tsx";
import type { CurveSnap } from "./curve_snap.ts";
import type { CurveEditMode } from "./use_curve_drag.ts";
import "./curve_modes.css";
import "./curve_modes_phone.css";

interface CurveModesProps {
    mode: CurveEditMode;
    snap: CurveSnap;
    onModeChange: (mode: CurveEditMode) => void;
    onSnapChange: (snap: CurveSnap) => void;
}

/**
 * What a press on the graph does, and where the points stop.
 */
export function CurveModes({
    mode,
    snap,
    onModeChange,
    onSnapChange
}: CurveModesProps) {
    const { t } = useTranslation();
    return (
        <div className="curve_modes">
            <SegmentedControl
                label={t("curveEditorLocale.mode.label")}
                options={[
                    {
                        value: "points",
                        label: t("curveEditorLocale.mode.points")
                    },
                    { value: "draw", label: t("curveEditorLocale.mode.draw") },
                    {
                        value: "select",
                        label: t("curveEditorLocale.mode.select")
                    }
                ]}
                value={mode}
                onChange={onModeChange}
            />
            <label className="curve_snap">
                <span>{t("curveEditorLocale.snap.label")}</span>
                <select
                    className="pretty_input"
                    // Phones hide the text
                    aria-label={t("curveEditorLocale.snap.label")}
                    value={snap}
                    onChange={(e) => {
                        const { value } = e.target;
                        onSnapChange(
                            value === "values" || value === "grid"
                                ? value
                                : "off"
                        );
                    }}
                >
                    <option value="values">
                        {t("curveEditorLocale.snap.values")}
                    </option>
                    <option value="grid">
                        {t("curveEditorLocale.snap.grid")}
                    </option>
                    <option value="off">
                        {t("curveEditorLocale.snap.off")}
                    </option>
                </select>
            </label>
        </div>
    );
}
