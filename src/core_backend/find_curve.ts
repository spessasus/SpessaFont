import type { CustomCurveView } from "./entity_views.ts";

const INDEXES = new WeakMap<
    readonly CustomCurveView[],
    ReadonlyMap<number, CustomCurveView>
>();

/**
 * The custom curve of a modulator source's view. A bank can hold over a hundred thousand curves
 * and each modulator looks its own up, so a list is indexed once.
 */
export function findCurve(
    customCurves: readonly CustomCurveView[],
    id: number | undefined
) {
    if (id === undefined) {
        return undefined;
    }
    let index = INDEXES.get(customCurves);
    if (!index) {
        index = new Map(customCurves.map((c) => [c.id, c]));
        INDEXES.set(customCurves, index);
    }
    return index.get(id);
}
