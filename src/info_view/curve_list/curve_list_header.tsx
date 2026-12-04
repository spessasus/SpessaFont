import { useTranslation } from "react-i18next";
import { useLayout } from "../../layout/layout_context.ts";
import { OverviewPanelHeader } from "../overview_panel_header.tsx";

interface CurveListHeaderProps {
    query: string;
    unusedCount: number;
    onQueryChange: (query: string) => void;
    onNew: () => void;
    onDeleteUnused: () => void;
    onBack: () => void;
}

/**
 * The title and the controls above the curve list.
 */
export function CurveListHeader({
    query,
    unusedCount,
    onQueryChange,
    onNew,
    onDeleteUnused,
    onBack
}: CurveListHeaderProps) {
    const { t } = useTranslation();
    const layout = useLayout();
    const newButton = (
        <button
            type="button"
            className="pretty_button hover_brightness responsive_button"
            onClick={onNew}
        >
            {t("curveEditorLocale.list.new")}
        </button>
    );
    return (
        <>
            {layout === "phone" ? (
                <OverviewPanelHeader
                    onBack={onBack}
                    title={t("curveEditorLocale.list.title")}
                >
                    {newButton}
                </OverviewPanelHeader>
            ) : (
                <h2 className="curve_list_title">
                    {t("curveEditorLocale.list.title")}
                </h2>
            )}
            <div className="curve_list_controls">
                {layout === "phone" ? null : newButton}
                <input
                    className="pretty_input"
                    type="search"
                    placeholder={t("modulatorLocale.curves.search")}
                    aria-label={t("modulatorLocale.curves.search")}
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                />
                <button
                    type="button"
                    className="pretty_button hover_brightness responsive_button"
                    disabled={unusedCount === 0}
                    onClick={onDeleteUnused}
                >
                    {t("curveEditorLocale.list.deleteUnused", {
                        count: unusedCount
                    })}
                </button>
            </div>
        </>
    );
}
