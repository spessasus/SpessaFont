import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { useDialogs } from "../dialogs/dialogs_context.ts";
import { CURVE_RANGE, type CurvePoint, isSamePoints } from "./curve_points.ts";
import {
    type CurvePart,
    flipPart,
    mirrorPart,
    reversePart,
    simplifyPart,
    smoothPart,
    type ToolResult
} from "./curve_tools.ts";
import { ShapeTools } from "./shape_tools.tsx";
import { FitTool } from "./fit_tool.tsx";
import { ToolSection } from "./tool_section.tsx";
import { ToolButton } from "./tool_button.tsx";
import { CurveTextDialog } from "./curve_text_dialog.tsx";
import "./curve_tools_panel.css";
import "./curve_tools_panel_phone.css";

/**
 * Simplifying may change the output by this much, 1% of the graph.
 */
const SIMPLIFY_TOLERANCE = CURVE_RANGE / 100;

interface CurveToolsPanelProps {
    points: readonly CurvePoint[];
    isBipolar: boolean;
    /**
     * What the tools change.
     */
    part: CurvePart;
    isWhole: boolean;
    /**
     * Whether the slider of the shapes makes the change in progress.
     */
    isSliding: boolean;
    onSlide: (points: readonly CurvePoint[]) => void;
    onSlideCancel: () => void;
    onApply: (result: ToolResult) => void;
    /**
     * Replaces the whole curve.
     */
    onReplace: (points: readonly CurvePoint[]) => void;
}

/**
 * The tools that change the whole curve or the selected part of it at once.
 */
export function CurveToolsPanel({
    points,
    isBipolar,
    part,
    isWhole,
    isSliding,
    onSlide,
    onSlideCancel,
    onApply,
    onReplace
}: CurveToolsPanelProps) {
    const { t } = useTranslation();
    const { openDialog } = useDialogs();

    const applyIfChanged = (
        next: readonly CurvePoint[],
        applyChange: () => void
    ) => {
        if (isSamePoints(next, points)) {
            // A press that does nothing would look broken
            toast(t("curveEditorLocale.tools.nothingChanged"));
            return;
        }
        applyChange();
    };

    const apply = (result: ToolResult) =>
        applyIfChanged(result.points, () => onApply(result));

    const editText = async () => {
        const edited = await openDialog<readonly CurvePoint[]>((onAnswer) => (
            <CurveTextDialog
                points={points}
                isBipolar={isBipolar}
                onAnswer={onAnswer}
            />
        ));
        if (edited) {
            applyIfChanged(edited, () => onReplace(edited));
        }
    };

    return (
        <div className="curve_tools">
            <div className="curve_tools_note">
                {t(
                    isWhole
                        ? "curveEditorLocale.tools.wholeCurve"
                        : "curveEditorLocale.tools.selectedPart"
                )}
            </div>
            <ShapeTools
                points={points}
                part={part}
                isSliding={isSliding}
                onSlide={onSlide}
                onSlideCancel={onSlideCancel}
                onApply={onApply}
            />
            <ToolSection title={t("curveEditorLocale.tools.flip")}>
                <ToolButton
                    label={t("curveEditorLocale.tools.reverse")}
                    hint={t("curveEditorLocale.tools.reverseHint")}
                    onClick={() => apply(reversePart(points, part))}
                />
                <ToolButton
                    label={t("curveEditorLocale.tools.upsideDown")}
                    hint={t("curveEditorLocale.tools.upsideDownHint")}
                    onClick={() => apply(flipPart(points, part))}
                />
                <ToolButton
                    label={t("curveEditorLocale.tools.mirrorLeft")}
                    hint={t("curveEditorLocale.tools.mirrorLeftHint")}
                    onClick={() =>
                        apply(mirrorPart(points, part, "left", isBipolar))
                    }
                />
                <ToolButton
                    label={t("curveEditorLocale.tools.mirrorRight")}
                    hint={t("curveEditorLocale.tools.mirrorRightHint")}
                    onClick={() =>
                        apply(mirrorPart(points, part, "right", isBipolar))
                    }
                />
            </ToolSection>
            <FitTool
                // The fields start at the full range of the polarity
                key={String(isBipolar)}
                points={points}
                part={part}
                isBipolar={isBipolar}
                onApply={apply}
            />
            <ToolSection title={t("curveEditorLocale.tools.clean")}>
                <ToolButton
                    label={t("curveEditorLocale.tools.smooth")}
                    hint={t("curveEditorLocale.tools.smoothHint")}
                    onClick={() => apply(smoothPart(points, part))}
                />
                <ToolButton
                    label={t("curveEditorLocale.tools.simplify")}
                    hint={t("curveEditorLocale.tools.simplifyHint")}
                    onClick={() =>
                        apply(simplifyPart(points, part, SIMPLIFY_TOLERANCE))
                    }
                />
            </ToolSection>
            <ToolButton
                label={t("curveEditorLocale.text.button")}
                onClick={() => void editText()}
            />
        </div>
    );
}
