import { CURVE_CENTER, CURVE_RANGE, inputToX } from "./curve_points.ts";
import { GRID_INPUTS, GRID_Y_STEP } from "./curve_snap.ts";

interface CurveGridProps {
    isBipolar: boolean;
}

function getGridPath() {
    const lines = GRID_INPUTS.map(
        (input) => `M${inputToX(input)},0V${CURVE_RANGE}`
    );
    for (let y = 0; y <= CURVE_RANGE; y += GRID_Y_STEP) {
        lines.push(`M0,${y}H${CURVE_RANGE}`);
    }
    return lines.join("");
}

const GRID_PATH = getGridPath();

/**
 * The grid lines, with the axes of a bipolar source in the middle.
 */
export function CurveGrid({ isBipolar }: CurveGridProps) {
    return (
        <>
            <path className="curve_graph_grid" d={GRID_PATH} />
            {isBipolar ? (
                <path
                    className="curve_graph_axis"
                    d={`M0,${CURVE_CENTER}H${CURVE_RANGE}M${CURVE_CENTER},0V${CURVE_RANGE}`}
                />
            ) : null}
        </>
    );
}
