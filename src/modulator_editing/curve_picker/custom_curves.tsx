import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";
import { ModulatorCurveTypes } from "spessasynth_core";
import type { CustomCurveView } from "../../core_backend/entity_views.ts";
import { useLayout } from "../../layout/layout_context.ts";
import { VirtualItemList } from "../../menu_list/virtual_item_list.tsx";
import { CurvePicture } from "./curve_picture.tsx";
import type { SpessaFontModulatorCurveType } from "./curve_shape.ts";
import "./custom_curves.css";
import "./custom_curves_phone.css";

/**
 * The desktop row height in pixels before a row is measured: the picture, the button's
 * padding and border, and the gap below.
 */
const DESKTOP_ROW_ESTIMATE = 77;
/**
 * The same for phones, where the picture is smaller.
 */
const PHONE_ROW_ESTIMATE = 61;

interface CustomCurvesProps {
    /**
     * The bank's custom curves.
     */
    curves: readonly CustomCurveView[];
    current: SpessaFontModulatorCurveType;
    /**
     * A picked curve, which closes the picker.
     */
    onPick: (c: SpessaFontModulatorCurveType) => void;
    /**
     * A change to the current custom curve that keeps the picker open.
     */
    onChange: (c: SpessaFontModulatorCurveType) => void;
}

/**
 * The bank's custom curves as a list with a search by name. The polarity and the direction are
 * switches, as they apply to any custom curve. The list is virtualized, as a bank can hold over
 * a hundred thousand curves.
 */
export function CustomCurves({
    curves,
    current,
    onPick,
    onChange
}: CustomCurvesProps) {
    const { t } = useTranslation();
    const layout = useLayout();
    const [query, setQuery] = useState("");
    // Filtering that many names takes a while, so the field does not wait for it
    const deferredQuery = useDeferredValue(query);
    // Until a custom curve is picked, the switches only say how the pictures are drawn and
    // what a pick sets. They start from the source, as the picker mounts each time it opens
    const [pending, setPending] = useState({
        bipolar: current.bipolar,
        positive: current.positive
    });
    const isCustom = current.id !== undefined;
    const { bipolar, positive } = isCustom ? current : pending;

    const setShape = (shape: { bipolar: boolean; positive: boolean }) => {
        if (isCustom) {
            onChange({ ...current, ...shape });
        } else {
            setPending(shape);
        }
    };

    const typed = deferredQuery.trim().toLowerCase();
    const matches =
        typed === ""
            ? curves
            : curves.filter((c) => c.name.toLowerCase().includes(typed));
    const currentView = isCustom
        ? matches.find((c) => c.id === current.id)
        : undefined;

    return (
        <div className="custom_curves">
            <div className="custom_curves_controls">
                <input
                    className="pretty_input custom_curves_search"
                    type="search"
                    placeholder={t("modulatorLocale.curves.search")}
                    aria-label={t("modulatorLocale.curves.search")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                <label className="custom_curves_switch">
                    <input
                        type="checkbox"
                        checked={bipolar}
                        onChange={(e) =>
                            setShape({ bipolar: e.target.checked, positive })
                        }
                    />
                    <span>{t("modulatorLocale.curves.bipolarSwitch")}</span>
                </label>
                <label className="custom_curves_switch">
                    <input
                        type="checkbox"
                        checked={!positive}
                        onChange={(e) =>
                            setShape({ bipolar, positive: !e.target.checked })
                        }
                    />
                    <span>{t("modulatorLocale.curves.negativeSwitch")}</span>
                </label>
            </div>
            {matches.length > 0 ? (
                <div className="custom_curves_list">
                    <VirtualItemList
                        // A new search starts at the top, or at the current curve
                        key={typed}
                        items={matches}
                        focusedItem={currentView}
                        groupRole="list"
                        rowEstimate={
                            layout === "phone"
                                ? PHONE_ROW_ESTIMATE
                                : DESKTOP_ROW_ESTIMATE
                        }
                        renderItem={(c, index) => {
                            const curve = {
                                curveType: ModulatorCurveTypes.custom,
                                bipolar,
                                positive,
                                points: c.points,
                                name: c.name,
                                id: c.id
                            };
                            const isCurrent = c === currentView;
                            return (
                                // Only the rendered rows are in the page, so each says
                                // where it is in the whole list
                                <div
                                    role="listitem"
                                    aria-setsize={matches.length}
                                    aria-posinset={index + 1}
                                >
                                    <button
                                        type="button"
                                        aria-pressed={isCurrent}
                                        className={`plain_button pretty_outline responsive_button custom_curves_pick ${isCurrent ? "selected" : ""}`}
                                        onClick={() => onPick(curve)}
                                    >
                                        <CurvePicture curve={curve} />
                                        <span className="custom_curves_name">
                                            {c.name ||
                                                t(
                                                    "modulatorLocale.curves.unnamed"
                                                )}
                                        </span>
                                    </button>
                                </div>
                            );
                        }}
                    />
                </div>
            ) : (
                <p className="custom_curves_empty">
                    {curves.length > 0
                        ? t("modulatorLocale.curves.noMatches")
                        : t("modulatorLocale.curves.noCurves")}
                </p>
            )}
        </div>
    );
}
