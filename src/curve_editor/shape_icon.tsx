import { CURVE_RANGE, STRAIGHT_LINE } from "./curve_points.ts";
import { applyShape, type CurveShape } from "./curve_tools.ts";
import "./shape_icon.css";

const ICON_SIZE = 16;
const ICON_STEPS = 4;

interface ShapeIconProps {
    shape: CurveShape;
}

/**
 * A small picture of the shape, made by the tool itself.
 */
export function ShapeIcon({ shape }: ShapeIconProps) {
    const { points } = applyShape(
        STRAIGHT_LINE,
        { first: 0, last: 1 },
        shape,
        1,
        ICON_STEPS
    );
    const scale = ICON_SIZE / CURVE_RANGE;
    return (
        <svg
            className="shape_icon"
            viewBox={`-1 -1 ${ICON_SIZE + 2} ${ICON_SIZE + 2}`}
            aria-hidden={true}
        >
            <polyline
                points={points
                    .map(({ x, y }) => `${x * scale},${ICON_SIZE - y * scale}`)
                    .join(" ")}
            />
        </svg>
    );
}
