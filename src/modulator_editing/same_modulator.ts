import type {
    CustomCurveView,
    ModulatorSourceView,
    ModulatorView
} from "../core_backend/entity_views.ts";
import { findCurve } from "../core_backend/find_curve.ts";
import { isSamePoints } from "../curve_editor/curve_points.ts";

type CustomCurves = readonly CustomCurveView[];

/**
 * Custom curves are the same when their points are, as in core.
 */
function isSameCurve(
    a: number | undefined,
    b: number | undefined,
    customCurves: CustomCurves
) {
    if (a === b) {
        return true;
    }
    const curveA = findCurve(customCurves, a);
    const curveB = findCurve(customCurves, b);
    return (
        curveA !== undefined &&
        curveB !== undefined &&
        isSamePoints(curveA.points, curveB.points)
    );
}

function isSameSource(
    a: ModulatorSourceView,
    b: ModulatorSourceView,
    customCurves: CustomCurves
) {
    return (
        a.index === b.index &&
        a.isCC === b.isCC &&
        a.isBipolar === b.isBipolar &&
        a.isNegative === b.isNegative &&
        a.curveType === b.curveType &&
        isSameCurve(a.curveId, b.curveId, customCurves)
    );
}

/**
 * Core's `Modulator.isIdentical` on views: the same sources, destination and transform, which
 * is what makes a zone modulator override a default one. With `shouldCompareAmount`, the amounts must
 * match too, so the two play the same.
 */
export function isSameModulator(
    a: ModulatorView,
    b: ModulatorView,
    shouldCompareAmount: boolean,
    customCurves: CustomCurves
) {
    return (
        isSameSource(a.primarySource, b.primarySource, customCurves) &&
        isSameSource(a.secondarySource, b.secondarySource, customCurves) &&
        a.destination === b.destination &&
        a.transformType === b.transformType &&
        (!shouldCompareAmount || a.transformAmount === b.transformAmount)
    );
}

const NO_CURVES: CustomCurves = [];

/**
 * Whether two zones have the same modulators, in the same order and with the same amounts.
 * The ids do not count, as the partner of a stereo pair gets copies. Their custom curves have to
 * be the very same ones, because an edit of a curve does not change an equal one.
 */
export function isSameModulatorList(
    a: readonly ModulatorView[],
    b: readonly ModulatorView[]
) {
    return (
        a.length === b.length &&
        // Without the curves, their points are not compared
        a.every((m, i) => isSameModulator(m, b[i], true, NO_CURVES))
    );
}
