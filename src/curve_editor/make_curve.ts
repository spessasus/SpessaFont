import { CustomCurve } from "spessasynth_core";
import type { CustomCurveView } from "../core_backend/entity_views.ts";
import { getFreeName } from "../utils/element_name.ts";
import type { CurvePoint } from "./curve_points.ts";

/**
 * A name no other curve has. With the same name, a pasted element could get another curve with
 * equal points instead of its own (see `BankDocument.adoptCurves`).
 */
export function getFreeCurveName(
    wantedName: string,
    otherCurves: readonly CustomCurveView[]
) {
    const names = new Set(otherCurves.map((c) => c.name));
    return getFreeName(wantedName, (name) => names.has(name));
}

/**
 * A new curve with a name of its own.
 */
export function makeCurve(
    points: readonly CurvePoint[],
    wantedName: string,
    customCurves: readonly CustomCurveView[]
) {
    return new CustomCurve(points, getFreeCurveName(wantedName, customCurves));
}
