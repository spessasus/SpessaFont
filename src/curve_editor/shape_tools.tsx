import { useState } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { ControllerRange } from "../fancy_inputs/controller_range/controller_range.tsx";
import { type CurvePoint, isSamePoints } from "./curve_points.ts";
import {
    applyShape,
    type CurvePart,
    type CurveShape,
    type ToolResult
} from "./curve_tools.ts";
import { ToolButton } from "./tool_button.tsx";
import { ToolSection } from "./tool_section.tsx";
import { ShapeIcon } from "./shape_icon.tsx";
import "./shape_tools.css";

const SHAPES = [
    { shape: "linear", label: "curveEditorLocale.tools.linear" },
    { shape: "concave", label: "curveEditorLocale.tools.concave" },
    { shape: "convex", label: "curveEditorLocale.tools.convex" },
    { shape: "sCurve", label: "curveEditorLocale.tools.sCurve" },
    { shape: "steps", label: "curveEditorLocale.tools.steps" }
] as const;
const MIN_STEPS = 2;
const MAX_STEPS = 32;

/**
 * A filled in shape, whose amount can change until the curve is edited another way.
 */
interface FilledShape {
    readonly shape: CurveShape;
    /**
     * The curve before the shape and the part that was filled.
     */
    readonly start: ToolResult;
    readonly filled: ToolResult;
}

interface ShapeToolsProps {
    points: readonly CurvePoint[];
    part: CurvePart;
    /**
     * Whether the slider makes the change in progress. Another edit (an undo) ends that.
     */
    isSliding: boolean;
    /**
     * Shows the points while the slider moves.
     */
    onSlide: (points: readonly CurvePoint[]) => void;
    onSlideCancel: () => void;
    onApply: (result: ToolResult) => void;
}

/**
 * Fills the part with a shape. The slider then changes the shape just filled in, and before that
 * the next one.
 */
export function ShapeTools({
    points,
    part,
    isSliding,
    onSlide,
    onSlideCancel,
    onApply
}: ShapeToolsProps) {
    const { t } = useTranslation();
    const [strength, setStrength] = useState(100);
    const [stepCount, setStepCount] = useState(8);
    // The slider's value while it moves, and the shape it changes
    const [slide, setSlide] = useState<{
        readonly value: number;
        readonly shape: FilledShape | null;
    } | null>(null);
    const [last, setLast] = useState<FilledShape | null>(null);
    const isLastPart =
        last?.filled.part.first === part.first &&
        last.filled.part.last === part.last;
    const active =
        isLastPart && isSamePoints(last.filled.points, points) ? last : null;

    const fill = (
        { shape, start }: Pick<FilledShape, "shape" | "start">,
        amount: number,
        steps: number
    ) => applyShape(start.points, start.part, shape, amount / 100, steps);

    const apply = (
        target: Pick<FilledShape, "shape" | "start">,
        amount: number,
        steps: number
    ) => {
        const result = fill(target, amount, steps);
        setLast({ ...target, filled: result });
        onApply(result);
    };

    const held = isSliding ? slide : null;
    const changed = held ? held.shape : active;
    const isSteps = changed?.shape === "steps";
    const shownValue = held?.value ?? (isSteps ? stepCount : strength);

    const handleSlide = (value: number) => {
        setSlide({ value, shape: changed });
        if (!changed) {
            onSlide(points);
            return;
        }
        const result = isSteps
            ? fill(changed, strength, value)
            : fill(changed, value, stepCount);
        onSlide(result.points);
    };

    const commitSlide = () => {
        if (!held) {
            return;
        }
        onSlideCancel();
        if (isSteps) {
            setStepCount(held.value);
            apply(changed, strength, held.value);
            return;
        }
        setStrength(held.value);
        if (changed) {
            apply(changed, held.value, stepCount);
        }
    };

    const handleShape = (shape: CurveShape) => {
        if (points[part.first].x === points[part.last].x) {
            // There is nothing to fill between the points of a vertical step
            toast(t("curveEditorLocale.tools.nothingChanged"));
            return;
        }
        apply(
            // Another shape replaces the one just filled in
            { shape, start: active?.start ?? { points, part } },
            strength,
            stepCount
        );
    };

    return (
        <ToolSection title={t("curveEditorLocale.tools.shapes")}>
            {SHAPES.map(({ shape, label }) => (
                <ToolButton
                    key={shape}
                    label={t(label)}
                    isActive={active?.shape === shape}
                    onClick={() => handleShape(shape)}
                >
                    <ShapeIcon shape={shape} />
                </ToolButton>
            ))}
            <div
                className="shape_amount"
                // A key step ends with the key, which may come up after the focus left
                onBlur={commitSlide}
            >
                <ControllerRange
                    key={isSteps ? "steps" : "strength"}
                    min={isSteps ? MIN_STEPS : 0}
                    max={isSteps ? MAX_STEPS : 100}
                    value={shownValue}
                    text={
                        isSteps
                            ? t("curveEditorLocale.tools.stepCount", {
                                  count: shownValue
                              })
                            : t("curveEditorLocale.tools.strength", {
                                  percent: shownValue
                              })
                    }
                    onChange={handleSlide}
                    onCommit={commitSlide}
                    onCancel={onSlideCancel}
                />
            </div>
        </ToolSection>
    );
}
