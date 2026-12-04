import { CustomCurve, type Modulator } from "spessasynth_core";
import type {
    BankViews,
    InstrumentView,
    ModulatorView,
    PresetView
} from "../core_backend/entity_views.ts";
import { isStandardCurve } from "../core_backend/sfe_data.ts";
import { getObjectId } from "../utils/object_id.ts";

type CurveUses = ReadonlyMap<number, number>;

const NO_USES: CurveUses = new Map();
/**
 * An element keeps its view until it changes, so an edit only counts the changed ones again.
 */
const ELEMENT_USES = new WeakMap<PresetView | InstrumentView, CurveUses>();

function addUses(total: Map<number, number>, uses: CurveUses) {
    for (const [id, count] of uses) {
        total.set(id, (total.get(id) ?? 0) + count);
    }
}

/**
 * How many of the modulators use each custom curve, by the curve's view id.
 */
function countModulators(modulators: readonly ModulatorView[]) {
    let uses: Map<number, number> | undefined;
    const addUse = (id: number | undefined) => {
        if (id === undefined) {
            return;
        }

        uses ??= new Map();
        uses.set(id, (uses.get(id) ?? 0) + 1);
    };
    for (const { primarySource, secondarySource } of modulators) {
        addUse(primarySource.curveId);
        // Both sources of a modulator can use one curve
        if (secondarySource.curveId !== primarySource.curveId) {
            addUse(secondarySource.curveId);
        }
    }
    return uses ?? NO_USES;
}

function getElementUses(element: PresetView | InstrumentView) {
    const known = ELEMENT_USES.get(element);
    if (known) {
        return known;
    }
    const total = new Map<number, number>();
    for (const zone of [element.globalZone, ...element.zones]) {
        addUses(total, countModulators(zone.modulators));
    }
    const uses = total.size === 0 ? NO_USES : total;
    ELEMENT_USES.set(element, uses);
    return uses;
}

/**
 * How many modulators of the bank use each custom curve, by the curve's view id.
 */
export function countCurveUses({
    presets,
    instruments,
    defaultModulators
}: Pick<BankViews, "presets" | "instruments" | "defaultModulators">) {
    const total = new Map<number, number>();
    for (const elements of [presets, instruments]) {
        for (const element of elements.values()) {
            addUses(total, getElementUses(element));
        }
    }
    addUses(total, countModulators(defaultModulators));
    return total;
}

/**
 * The curves that no modulator uses, or would use without the given instruments.
 * @param curves the curves to look at
 * @param views the bank's current views
 * @param leftOut the view ids of the instruments that do not count
 */
export function findUnusedCurves(
    curves: readonly CustomCurve[],
    views: BankViews,
    leftOut: ReadonlySet<number> = new Set()
) {
    const uses = countCurveUses({
        ...views,
        instruments: new Map(
            [...views.instruments].filter(([id]) => !leftOut.has(id))
        )
    });
    return curves.filter((c) => !uses.has(getObjectId(c)));
}

/**
 * The curves the bank does not need once it gets other default modulators, as the new list brings
 * one with the same name (an edited standard curve at a reset). Curves with other names were made
 * by hand and stay, and so do unedited standard ones, which the new list uses again.
 * @param before the default modulators now
 * @param after the new ones
 * @param views the bank's current views
 */
export function findReplacedCurves(
    before: readonly Modulator[],
    after: readonly Modulator[],
    views: BankViews
) {
    const getCurves = (modulators: readonly Modulator[]) =>
        new Set(
            modulators
                .flatMap((m) => [
                    m.primarySource.curve,
                    m.secondarySource.curve
                ])
                .filter((c) => c instanceof CustomCurve)
        );
    const kept = getCurves(after);
    const names = new Set(Array.from(kept, (c) => c.name));
    return findUnusedCurves(
        [...getCurves(before)].filter(
            (c) => !kept.has(c) && names.has(c.name) && !isStandardCurve(c)
        ),
        { ...views, defaultModulators: [] }
    );
}
