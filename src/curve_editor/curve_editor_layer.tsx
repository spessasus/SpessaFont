import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import "./curve_editor_layer.css";
import "./curve_editor_layer_phone.css";
import { useBackHandler } from "../hooks/use_back_handler.ts";
import { usePresence } from "../hooks/use_presence.ts";
import { useLayout } from "../layout/layout_context.ts";
import { BACK_LEVELS } from "../phone_shell/back_stack.ts";
import { PhoneLayerHeader } from "../phone_shell/phone_layer_header.tsx";
import { isFocusLost, rememberFocus } from "../utils/focus_return.ts";

interface CurveEditorLayerProps {
    onClose: () => void;
    children: ReactNode;
}

/**
 * Covers the list the curve editor was opened from, which keeps its scroll position under it.
 * The parent needs a position, and the list must be inert while the editor is open.
 */
export function CurveEditorLayer({ onClose, children }: CurveEditorLayerProps) {
    const { t } = useTranslation();
    const layout = useLayout();
    const { ref, isClosing } = usePresence<HTMLDivElement>();

    useBackHandler(true, BACK_LEVELS.curveEditor, () => {
        onClose();
        return true;
    });

    const restoreFocus = useRef<(() => void) | null>(null);

    // The graph takes the focus for its keys, and the button that opened the editor gets it back
    useEffect(() => {
        if (isClosing) {
            return;
        }
        // Once, as React runs effects twice in development and the graph has the focus by then
        restoreFocus.current ??= rememberFocus();
        const layer = ref.current;
        layer
            ?.querySelector<HTMLElement>("[role=application]")
            ?.focus({ preventScroll: true });
        return () => {
            // An undo can close the editor while the focus is somewhere else
            if (isFocusLost() || layer?.contains(document.activeElement)) {
                restoreFocus.current?.();
            }
        };
    }, [isClosing, ref]);

    return (
        <div
            ref={ref}
            // Focusable, so a click between the controls keeps the keys here
            tabIndex={-1}
            className="curve_editor_layer"
            data-state={isClosing ? "closing" : "open"}
            inert={isClosing}
        >
            {layout === "phone" ? (
                <PhoneLayerHeader
                    icon="back"
                    buttonLabel={t("curveEditorLocale.back")}
                    onButton={onClose}
                    title={t("curveEditorLocale.title")}
                />
            ) : (
                <div className="curve_editor_header">
                    <button
                        type="button"
                        className="pretty_button hover_brightness responsive_button"
                        onClick={onClose}
                    >
                        &larr; {t("curveEditorLocale.back")}
                    </button>
                    <h2>{t("curveEditorLocale.title")}</h2>
                </div>
            )}
            {children}
        </div>
    );
}
