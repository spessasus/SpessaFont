import { useTranslation } from "react-i18next";
import { useLayout } from "../layout/layout_context.ts";
import { WaitingInput } from "../fancy_inputs/waiting_input/waiting_input.tsx";
import {
    type CurvePoint,
    END_INPUT,
    inputToX,
    outputToY,
    xToInput,
    yToOutput
} from "./curve_points.ts";
import { isEndPoint, type PointSelection } from "./curve_edit.ts";
import { PointStepper } from "./point_stepper.tsx";
import type { CurveEditMode } from "./use_curve_drag.ts";
import "./point_fields.css";
import "./point_fields_phone.css";

const HINTS = {
    points: "curveEditorLocale.mode.pointsHint",
    draw: "curveEditorLocale.mode.drawHint",
    select: "curveEditorLocale.mode.selectHint"
} as const;

interface PointFieldsProps {
    points: readonly CurvePoint[];
    isBipolar: boolean;
    selection: PointSelection;
    mode: CurveEditMode;
    onSelectNext: (direction: 1 | -1) => void;
    onMove: (by: CurvePoint, isStep: boolean) => void;
    /**
     * Moves the point by MIDI values and percent.
     */
    onStep: (inputs: number, percent: number) => void;
    onDelete: () => void;
}

/**
 * The exact place of the selected point, or what the graph does while none is selected.
 */
export function PointFields({
    points,
    isBipolar,
    selection,
    mode,
    onSelectNext,
    onMove,
    onStep,
    onDelete
}: PointFieldsProps) {
    const { t } = useTranslation();
    const layout = useLayout();
    const [index] = selection;
    if (index === undefined) {
        return <div className="point_fields">{t(HINTS[mode])}</div>;
    }
    const canDelete = [...selection].some((i) => !isEndPoint(points, i));
    const removalButton = (
        <button
            type="button"
            className="pretty_button hover_brightness responsive_button"
            disabled={!canDelete}
            onClick={onDelete}
        >
            {t("curveEditorLocale.point.delete")}
        </button>
    );
    if (selection.size > 1) {
        return (
            <div className="point_fields">
                <span className="point_fields_title">
                    {t("curveEditorLocale.point.selected", {
                        count: selection.size
                    })}
                </span>
                {removalButton}
            </div>
        );
    }

    const { x, y } = points[index];
    const isEnd = isEndPoint(points, index);
    const inputField = (
        <WaitingInput
            type="text"
            inputMode="decimal"
            className="pretty_input monospaced"
            aria-label={t("curveEditorLocale.point.input")}
            // The ends stay at the ends of the input
            disabled={isEnd}
            min={0}
            max={END_INPUT}
            value={xToInput(x)}
            onCommit={(value) => {
                onMove({ x: inputToX(value) - x, y: 0 }, false);
                return value;
            }}
        />
    );
    const outputField = (
        <WaitingInput
            type="text"
            // The decimal keypad has no minus sign
            inputMode={isBipolar ? "text" : "decimal"}
            className="pretty_input monospaced"
            aria-label={t("curveEditorLocale.point.output")}
            suffix="%"
            min={isBipolar ? -100 : 0}
            max={100}
            value={yToOutput(y, isBipolar)}
            onCommit={(value) => {
                onMove({ x: 0, y: outputToY(value, isBipolar) - y }, false);
                return value;
            }}
        />
    );

    return (
        <div className="point_fields">
            <div className="point_fields_title">
                <button
                    type="button"
                    className="pretty_button hover_brightness responsive_button"
                    aria-label={t("curveEditorLocale.point.previous")}
                    title={t("curveEditorLocale.point.previous")}
                    disabled={index === 0}
                    onClick={() => onSelectNext(-1)}
                >
                    &lsaquo;
                </button>
                <span>
                    {t("curveEditorLocale.point.position", {
                        number: index + 1,
                        count: points.length
                    })}
                </span>
                <button
                    type="button"
                    className="pretty_button hover_brightness responsive_button"
                    aria-label={t("curveEditorLocale.point.next")}
                    title={t("curveEditorLocale.point.next")}
                    disabled={index === points.length - 1}
                    onClick={() => onSelectNext(1)}
                >
                    &rsaquo;
                </button>
            </div>
            {/* A held − or + must not go on with another point, so each point has its own */}
            <div className="point_field" key={`input ${index}`}>
                <span aria-hidden={true}>
                    {t("curveEditorLocale.point.input")}
                </span>
                {layout === "phone" ? (
                    <PointStepper
                        downLabel={t("curveEditorLocale.point.inputDown")}
                        upLabel={t("curveEditorLocale.point.inputUp")}
                        isDisabled={isEnd}
                        onStep={(steps) => onStep(steps, 0)}
                    >
                        {inputField}
                    </PointStepper>
                ) : (
                    inputField
                )}
            </div>
            <div className="point_field" key={`output ${index}`}>
                <span aria-hidden={true}>
                    {t("curveEditorLocale.point.output")}
                </span>
                {layout === "phone" ? (
                    <PointStepper
                        downLabel={t("curveEditorLocale.point.outputDown")}
                        upLabel={t("curveEditorLocale.point.outputUp")}
                        onStep={(steps) => onStep(0, steps)}
                    >
                        {outputField}
                    </PointStepper>
                ) : (
                    outputField
                )}
            </div>
            {removalButton}
        </div>
    );
}
