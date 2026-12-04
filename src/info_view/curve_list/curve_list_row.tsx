import { ModulatorCurveTypes } from "spessasynth_core";
import { useTranslation } from "react-i18next";
import type { CustomCurveView } from "../../core_backend/entity_views.ts";
import { CurvePicture } from "../../modulator_editing/curve_picker/curve_picture.tsx";
import { CopyIcon, DeleteIcon } from "../../utils/icons/edit_icons.tsx";

interface CurveListRowProps {
    curve: CustomCurveView;
    useCount: number;
    /**
     * Where the row is in the whole list, as only some rows are in the page.
     */
    position: number;
    count: number;
    onEdit: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
}

export function CurveListRow({
    curve,
    useCount,
    position,
    count,
    onEdit,
    onDuplicate,
    onDelete
}: CurveListRowProps) {
    const { t } = useTranslation();
    const name = curve.name || t("modulatorLocale.curves.unnamed");
    const removalLabel =
        useCount > 0
            ? t("curveEditorLocale.list.deleteUsed")
            : t("curveEditorLocale.list.delete", { name });
    return (
        <div
            className="curve_list_row"
            role="listitem"
            aria-setsize={count}
            aria-posinset={position}
        >
            <button
                type="button"
                className="plain_button pretty_outline hover_brightness responsive_button curve_list_edit"
                aria-label={t("curveEditorLocale.list.edit", { name })}
                // Takes the focus after the row before it is deleted
                data-list-row=""
                onClick={onEdit}
            >
                <CurvePicture
                    curve={{
                        curveType: ModulatorCurveTypes.custom,
                        bipolar: false,
                        positive: true,
                        points: curve.points
                    }}
                />
                <div className="curve_list_name">{name}</div>
                <div className="curve_list_uses">
                    {t("curveEditorLocale.list.uses", { count: useCount })}
                </div>
            </button>
            <button
                type="button"
                className="pretty_button hover_brightness responsive_button curve_list_action"
                aria-label={t("curveEditorLocale.list.duplicate", { name })}
                title={t("curveEditorLocale.list.duplicate", { name })}
                onClick={onDuplicate}
            >
                <CopyIcon />
            </button>
            <button
                type="button"
                className="pretty_button hover_brightness responsive_button curve_list_action"
                aria-label={removalLabel}
                title={removalLabel}
                disabled={useCount > 0}
                onClick={onDelete}
            >
                <DeleteIcon />
            </button>
        </div>
    );
}
