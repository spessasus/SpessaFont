import { useState } from "react";
import { useTranslation } from "react-i18next";
import { WaitingInput } from "../fancy_inputs/waiting_input/waiting_input.tsx";
import { type CurvePoint, outputToY } from "./curve_points.ts";
import { type CurvePart, fitPart, type ToolResult } from "./curve_tools.ts";
import { ToolSection } from "./tool_section.tsx";
import { ToolButton } from "./tool_button.tsx";
import "./fit_tool.css";

interface FitToolProps {
    points: readonly CurvePoint[];
    part: CurvePart;
    isBipolar: boolean;
    onApply: (result: ToolResult) => void;
}

/**
 * Stretches the output into a range in percent.
 */
export function FitTool({ points, part, isBipolar, onApply }: FitToolProps) {
    const { t } = useTranslation();
    const min = isBipolar ? -100 : 0;
    const [lowest, setLowest] = useState(min);
    const [highest, setHighest] = useState(100);
    const fields = [
        {
            label: t("curveEditorLocale.tools.lowest"),
            value: lowest,
            setValue: setLowest
        },
        {
            label: t("curveEditorLocale.tools.highest"),
            value: highest,
            setValue: setHighest
        }
    ];
    return (
        <ToolSection title={t("curveEditorLocale.tools.scale")}>
            {fields.map(({ label, value, setValue }) => (
                <WaitingInput
                    key={label}
                    type="text"
                    inputMode={isBipolar ? "text" : "decimal"}
                    className="pretty_input monospaced fit_tool_field"
                    aria-label={label}
                    title={label}
                    suffix="%"
                    min={min}
                    max={100}
                    value={value}
                    onCommit={(typed) => {
                        setValue(typed);
                        return typed;
                    }}
                />
            ))}
            <ToolButton
                label={t("curveEditorLocale.tools.fit")}
                hint={t("curveEditorLocale.tools.fitHint")}
                onClick={() =>
                    onApply(
                        fitPart(
                            points,
                            part,
                            outputToY(lowest, isBipolar),
                            outputToY(highest, isBipolar)
                        )
                    )
                }
            />
        </ToolSection>
    );
}
