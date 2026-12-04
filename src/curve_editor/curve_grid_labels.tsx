import { useTranslation } from "react-i18next";
import { CURVE_RANGE, inputToX, yToOutput } from "./curve_points.ts";
import { GRID_INPUTS, GRID_Y_STEP } from "./curve_snap.ts";

/**
 * Every second horizontal grid line has its output next to it.
 */
const LABELED_YS = [0, 2, 4, 6, 8].map((line) => line * GRID_Y_STEP);

interface CurveGridLabelsProps {
    isBipolar: boolean;
}

/**
 * The numbers along the axes. They are next to the picture, which is stretched to its space.
 */
export function CurveGridLabels({ isBipolar }: CurveGridLabelsProps) {
    const { t } = useTranslation();
    return (
        <>
            <div className="curve_graph_outputs" aria-hidden={true}>
                {LABELED_YS.map((y) => (
                    <div
                        key={y}
                        style={{ "--label-place": 1 - y / CURVE_RANGE }}
                    >
                        {t("curveEditorLocale.percent", {
                            percent: yToOutput(y, isBipolar)
                        })}
                    </div>
                ))}
            </div>
            <div className="curve_graph_inputs" aria-hidden={true}>
                {GRID_INPUTS.map((input) => (
                    <div
                        key={input}
                        style={{
                            "--label-place": inputToX(input) / CURVE_RANGE
                        }}
                    >
                        {input}
                    </div>
                ))}
            </div>
        </>
    );
}
