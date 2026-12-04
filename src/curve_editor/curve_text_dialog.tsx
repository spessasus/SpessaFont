import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ToolDialog } from "../dialogs/tool_dialog.tsx";
import type { CurvePoint } from "./curve_points.ts";
import { formatCurveText, parseCurveText } from "./curve_text.ts";
import "./curve_text_dialog.css";
import "./curve_text_dialog_phone.css";

interface CurveTextDialogProps {
    points: readonly CurvePoint[];
    isBipolar: boolean;
    onAnswer: (points: readonly CurvePoint[] | undefined) => void;
}

/**
 * The points as lines of text, to type, copy or paste them.
 */
export function CurveTextDialog({
    points,
    isBipolar,
    onAnswer
}: CurveTextDialogProps) {
    const { t } = useTranslation();
    const messageId = useId();
    const [text, setText] = useState(() => formatCurveText(points, isBipolar));
    const result = parseCurveText(text, isBipolar);
    const lowest = isBipolar ? -100 : 0;

    let message;
    switch (result.kind) {
        case "badLine": {
            message = t("curveEditorLocale.text.badLine", {
                line: result.line,
                lowest
            });
            break;
        }

        case "tooFew": {
            message = t("curveEditorLocale.text.tooFew");
            break;
        }

        case "tooMany": {
            message = t("curveEditorLocale.text.tooMany");
            break;
        }

        case "points": {
            message = t("curveEditorLocale.point.count", {
                count: result.points.length
            });
        }
    }

    const isInvalid = result.kind !== "points";
    return (
        <ToolDialog
            title={t("curveEditorLocale.text.title")}
            canApply={!isInvalid}
            onCancel={() => onAnswer(undefined)}
            onApply={() =>
                onAnswer(result.kind === "points" ? result.points : undefined)
            }
        >
            <p className="tool_dialog_note">
                {t("curveEditorLocale.text.hint", { lowest })}
            </p>
            <textarea
                className="pretty_input curve_text"
                aria-label={t("curveEditorLocale.text.points")}
                aria-invalid={isInvalid}
                aria-describedby={messageId}
                spellCheck={false}
                rows={14}
                value={text}
                onChange={(e) => setText(e.target.value)}
            />
            <p
                id={messageId}
                className={isInvalid ? "warning" : "tool_dialog_note"}
                role="status"
            >
                {message}
            </p>
        </ToolDialog>
    );
}
