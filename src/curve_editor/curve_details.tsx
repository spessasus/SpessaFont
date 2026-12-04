import { useTranslation } from "react-i18next";
import { WaitingInput } from "../fancy_inputs/waiting_input/waiting_input.tsx";
import { useBankEditor } from "../bank_editor/bank_editor_context.ts";
import type { CustomCurveView } from "../core_backend/entity_views.ts";
import { getFreeCurveName } from "./make_curve.ts";
import { MAX_NAME_LENGTH } from "../utils/element_name.ts";
import "./curve_details.css";
import "./curve_details_phone.css";

interface CurveDetailsProps {
    curve: CustomCurveView;
    /**
     * How many modulators use the curve, which all change with it.
     */
    useCount: number;
    onRename: (name: string) => void;
    /**
     * Left out where there is no modulator to give a copy to, or no other one uses the curve.
     */
    onUseCopy?: () => void;
}

/**
 * The name of a custom curve and where it is used.
 */
export function CurveDetails({
    curve,
    useCount,
    onRename,
    onUseCopy
}: CurveDetailsProps) {
    const { t } = useTranslation();
    const { session } = useBankEditor();

    const rename = (typed: string) => {
        const { customCurves } = session.store.getSnapshot().views;
        const name = getFreeCurveName(
            typed || t("curveEditorLocale.newCurve"),
            customCurves.filter((c) => c.id !== curve.id)
        );
        if (name !== curve.name) {
            onRename(name);
        }
        return name;
    };

    return (
        <div className="curve_details">
            <WaitingInput
                type="text"
                className="pretty_input monospaced"
                aria-label={t("curveEditorLocale.name")}
                placeholder={t("modulatorLocale.curves.unnamed")}
                maxLength={MAX_NAME_LENGTH}
                value={curve.name}
                onCommit={rename}
            />
            <div className="curve_details_uses">
                <span>
                    {useCount === 0
                        ? t("curveEditorLocale.unused")
                        : t("curveEditorLocale.usedBy", { count: useCount })}
                </span>
                {onUseCopy ? (
                    <button
                        type="button"
                        className="pretty_button hover_brightness responsive_button"
                        title={t("curveEditorLocale.useCopyHint")}
                        onClick={onUseCopy}
                    >
                        {t("curveEditorLocale.useCopy")}
                    </button>
                ) : null}
            </div>
        </div>
    );
}
