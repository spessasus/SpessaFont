import type { CustomCurve, ModulatorSource } from "spessasynth_core";
import { useTranslation } from "react-i18next";
import { useBankEditor } from "../bank_editor/bank_editor_context.ts";
import type { BankEditView } from "../core_backend/bank_view.ts";
import type {
    CustomCurveView,
    ModulatorSourceView
} from "../core_backend/entity_views.ts";
import { findCurve } from "../core_backend/find_curve.ts";
import { type CurvePoint, fillEnds, reverseInput } from "./curve_points.ts";
import { getStandardCurvePoints } from "./curve_tools.ts";
import { useCurveUses } from "./use_curve_uses.ts";
import { makeCurve } from "./make_curve.ts";
import { EditCustomCurveAction } from "./edit_custom_curve_action.ts";
import { CurveDetails } from "./curve_details.tsx";
import { CurveEditor } from "./curve_editor.tsx";
import { CurveEditorLayer } from "./curve_editor_layer.tsx";

interface SourceCurveEditorProps {
    source: ModulatorSourceView;
    /**
     * Whether the modulator is in both zones of a stereo pair, which use the same curve.
     */
    isStereoPair: boolean;
    /**
     * Whether the modulator's other source uses the same curve.
     */
    isOnBothSources: boolean;
    customCurves: readonly CustomCurveView[];
    getCustomCurve: (id: number) => CustomCurve | undefined;
    /**
     * What an undo of the curve's edits shows again.
     */
    shownView: BankEditView;
    /**
     * Tells the source's quick edits apart from those of another one.
     */
    mergeKey: string;
    /**
     * Receives a change to a copy of the source.
     */
    onSourceChange: (
        change: (copy: ModulatorSource) => void,
        mergeKey?: string
    ) => void;
    onClose: () => void;
}

/**
 * Edits the curve a modulator source uses now, so it follows undo and redo. A standard curve
 * becomes a custom one with the first edit.
 */
export function SourceCurveEditor({
    source,
    isStereoPair,
    isOnBothSources,
    customCurves,
    getCustomCurve,
    shownView,
    mergeKey,
    onSourceChange,
    onClose
}: SourceCurveEditorProps) {
    const { t } = useTranslation();
    const { session, apply } = useBankEditor();
    const uses = useCurveUses(session);
    const { isBipolar, isNegative, curveType } = source;
    const curve = findCurve(customCurves, source.curveId);
    const useCount = (curve && uses.get(curve.id)) ?? 0;

    // A negative source reads a custom curve from the end to the start, and is drawn that way
    let points: readonly CurvePoint[];
    if (!curve) {
        points = getStandardCurvePoints(curveType, isBipolar, isNegative);
    } else if (isNegative) {
        points = reverseInput(fillEnds(curve.points));
    } else {
        points = fillEnds(curve.points);
    }

    const editCurve = (
        id: number,
        change: { name?: string; points?: readonly CurvePoint[] },
        key?: string
    ) => {
        const edited = getCustomCurve(id);
        if (edited) {
            apply([new EditCustomCurveAction(edited, change, shownView)], key);
        }
    };

    const handleChange = (
        newPoints: readonly CurvePoint[],
        stepId?: number
    ) => {
        const key = stepId === undefined ? undefined : `${mergeKey} ${stepId}`;
        if (curve) {
            editCurve(
                curve.id,
                { points: isNegative ? reverseInput(newPoints) : newPoints },
                key
            );
            return;
        }
        const added = makeCurve(
            newPoints,
            t("curveEditorLocale.newCurve"),
            customCurves
        );
        onSourceChange((copy) => {
            copy.curve = added;
            copy.isNegative = false;
        }, key);
    };

    return (
        <CurveEditorLayer onClose={onClose}>
            <CurveEditor
                curveId={source.curveId}
                points={points}
                isBipolar={isBipolar}
                onChange={handleChange}
            >
                {curve ? (
                    <CurveDetails
                        curve={curve}
                        useCount={useCount}
                        onRename={(name) => editCurve(curve.id, { name })}
                        onUseCopy={
                            isOnBothSources || useCount > (isStereoPair ? 2 : 1)
                                ? () => {
                                      const copied = makeCurve(
                                          curve.points,
                                          curve.name ||
                                              t("curveEditorLocale.newCurve"),
                                          customCurves
                                      );
                                      onSourceChange((copy) => {
                                          copy.curve = copied;
                                      });
                                  }
                                : undefined
                        }
                    />
                ) : (
                    <div className="curve_tools_note">
                        {t("curveEditorLocale.standardHint")}
                    </div>
                )}
            </CurveEditor>
        </CurveEditorLayer>
    );
}
