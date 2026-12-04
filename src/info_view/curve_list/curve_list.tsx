import type { CustomCurve } from "spessasynth_core";
import { useDeferredValue, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./curve_list.css";
import "./curve_list_phone.css";
import { useBankEditor } from "../../bank_editor/bank_editor_context.ts";
import { CreateCustomCurveAction } from "../../curve_editor/create_custom_curve_action.ts";
import {
    type CurvePoint,
    STRAIGHT_LINE
} from "../../curve_editor/curve_points.ts";
import { DeleteCustomCurvesAction } from "../../curve_editor/delete_custom_curves_action.ts";
import { EditCustomCurveAction } from "../../curve_editor/edit_custom_curve_action.ts";
import { findUnusedCurves } from "../../curve_editor/curve_uses.ts";
import { ListCurveEditor } from "../../curve_editor/list_curve_editor.tsx";
import { useCurveUses } from "../../curve_editor/use_curve_uses.ts";
import type { CustomCurveView } from "../../core_backend/entity_views.ts";
import { findCurve } from "../../core_backend/find_curve.ts";
import { useCustomCurves } from "../../hooks/use_custom_curves.ts";
import { useKeptFocus } from "../../hooks/use_kept_focus.ts";
import { VirtualItemList } from "../../menu_list/virtual_item_list.tsx";
import { Presence } from "../../presence/presence.tsx";
import { makeCurve } from "../../curve_editor/make_curve.ts";
import { getObjectId } from "../../utils/object_id.ts";
import { CurveListHeader } from "./curve_list_header.tsx";
import { CurveListRow } from "./curve_list_row.tsx";

/**
 * The height of a row in pixels, in both layouts. A wrong one makes the list lay out every row
 * again while it scrolls, which a bank with a hundred thousand curves shows.
 */
const ROW_HEIGHT = 61;

interface CurveListProps {
    /**
     * Back to the overview, from the phone panel's bar.
     */
    onBack: () => void;
}

/**
 * The bank's custom curves with the number of modulators that use each. The unused ones are in
 * the file too and can be deleted here.
 */
export function CurveList({ onBack }: CurveListProps) {
    const { t } = useTranslation();
    const { session, apply } = useBankEditor();
    const { customCurves, getCustomCurve } = useCustomCurves(session);
    const uses = useCurveUses(session);
    const [query, setQuery] = useState("");
    // Filtering many names takes a while, so the field does not wait for it
    const deferredQuery = useDeferredValue(query);
    const [editedId, setEditedId] = useState<number | null>(null);
    // The row that takes the focus of a deleted one
    const [focusRequest, setFocusRequest] = useState<{
        readonly item: CustomCurveView;
    } | null>(null);
    const mainRef = useRef<HTMLDivElement>(null);
    const focusHandlers = useKeptFocus(() => mainRef.current);
    const edited = findCurve(customCurves, editedId ?? undefined);
    if (editedId !== null && !edited) {
        // An undo took the curve away, and a redo must not open the editor again
        setEditedId(null);
    }

    const typed = deferredQuery.trim().toLowerCase();
    const matches =
        typed === ""
            ? customCurves
            : customCurves.filter((c) => c.name.toLowerCase().includes(typed));
    const unusedCount = customCurves.filter((c) => !uses.has(c.id)).length;

    const addCurve = (points: readonly CurvePoint[], wantedName: string) => {
        const curve = makeCurve(
            points,
            wantedName || t("curveEditorLocale.newCurve"),
            customCurves
        );
        apply([new CreateCustomCurveAction(curve)]);
        setEditedId(getObjectId(curve));
        if (!curve.name.toLowerCase().includes(query.trim().toLowerCase())) {
            // The search would hide the curve once its editor closes
            setQuery("");
        }
    };

    const deleteCurves = (curves: readonly CustomCurve[]) => {
        // A modulator whose curve is gone could not be saved
        const { views } = session.store.getSnapshot();
        const unused = findUnusedCurves(curves, views);
        if (unused.length > 0) {
            apply([new DeleteCustomCurvesAction(unused)]);
        }
    };

    return (
        <div className="curve_list">
            {/* The curve editor covers it */}
            <div
                className="curve_list_main"
                ref={mainRef}
                tabIndex={-1}
                inert={edited !== undefined}
                {...focusHandlers}
                onFocus={(e) => {
                    focusHandlers.onFocus();
                    if (e.target !== e.currentTarget) {
                        // The row has the focus, and the list would scroll back to it later
                        setFocusRequest(null);
                    }
                }}
            >
                <CurveListHeader
                    query={query}
                    unusedCount={unusedCount}
                    onQueryChange={setQuery}
                    onNew={() =>
                        addCurve(STRAIGHT_LINE, t("curveEditorLocale.newCurve"))
                    }
                    onDeleteUnused={() =>
                        deleteCurves(session.document.bank.customCurves)
                    }
                    onBack={onBack}
                />
                {matches.length > 0 ? (
                    <VirtualItemList
                        // A new search starts at the top
                        key={typed}
                        items={matches}
                        focusedItem={edited ?? focusRequest?.item}
                        focusRequest={focusRequest}
                        groupRole="list"
                        rowEstimate={ROW_HEIGHT}
                        renderItem={(curve, index) => (
                            <CurveListRow
                                curve={curve}
                                useCount={uses.get(curve.id) ?? 0}
                                position={index + 1}
                                count={matches.length}
                                onEdit={() => setEditedId(curve.id)}
                                onDuplicate={() =>
                                    addCurve(curve.points, curve.name)
                                }
                                onDelete={() => {
                                    const next =
                                        matches.at(index + 1) ?? matches.at(-2);
                                    setFocusRequest(
                                        next ? { item: next } : null
                                    );
                                    const deleted = getCustomCurve(curve.id);
                                    deleteCurves(deleted ? [deleted] : []);
                                }}
                            />
                        )}
                    />
                ) : (
                    <p className="curve_list_empty">
                        {customCurves.length > 0
                            ? t("modulatorLocale.curves.noMatches")
                            : t("curveEditorLocale.list.empty")}
                    </p>
                )}
            </div>
            <Presence>
                {edited ? (
                    <ListCurveEditor
                        // Another curve can open while the last one still slides away
                        key={edited.id}
                        curve={edited}
                        useCount={uses.get(edited.id) ?? 0}
                        onChange={(change, mergeKey) => {
                            const curve = getCustomCurve(edited.id);
                            if (curve) {
                                apply(
                                    [
                                        new EditCustomCurveAction(
                                            curve,
                                            change,
                                            "info"
                                        )
                                    ],
                                    mergeKey
                                );
                            }
                        }}
                        onClose={() => setEditedId(null)}
                    />
                ) : null}
            </Presence>
        </div>
    );
}
