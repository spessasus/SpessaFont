import type {
    BankViews,
    CustomCurveView,
    InstrumentView,
    ModulatorView,
    PresetView,
    SampleView
} from "./entity_views.ts";

/**
 * The changes of one kind of element between two views.
 */
export interface ElementDiff<T> {
    /**
     * New views and views whose identity changed.
     */
    readonly changed: readonly T[];
    readonly removed: readonly number[];
    /**
     * The new order, only when it changed.
     */
    readonly order: readonly number[] | undefined;
}

/**
 * The changes of the custom curves. The order says which ones are still in the bank.
 */
export type CurveDiff = Omit<ElementDiff<CustomCurveView>, "removed">;

/**
 * Everything that differs between two bank views. Views keep their identity until their data
 * changes, so this is what a copy of the bank needs to catch up.
 */
export interface ViewDiff {
    readonly presets: ElementDiff<PresetView>;
    readonly instruments: ElementDiff<InstrumentView>;
    readonly samples: ElementDiff<SampleView>;
    /**
     * Only when they changed.
     */
    readonly defaultModulators: readonly ModulatorView[] | undefined;
    readonly customCurves: CurveDiff;
}

function diffElements<T>(
    previous: ReadonlyMap<number, T>,
    next: ReadonlyMap<number, T>,
    previousOrder: readonly number[],
    nextOrder: readonly number[]
) {
    const changed = new Array<T>();
    const removed = new Array<number>();
    // An unchanged map means unchanged views, so the walk is only paid for the touched kinds
    if (previous !== next) {
        for (const [id, view] of next) {
            if (previous.get(id) !== view) {
                changed.push(view);
            }
        }
        for (const id of previous.keys()) {
            if (!next.has(id)) {
                removed.push(id);
            }
        }
    }
    return {
        changed,
        removed,
        order: previousOrder === nextOrder ? undefined : nextOrder
    };
}

/**
 * Compared in their order first, as most edits change one curve and a bank can hold over a
 * hundred thousand.
 */
function diffCurves(
    previous: readonly CustomCurveView[],
    next: readonly CustomCurveView[]
) {
    if (previous === next) {
        return { changed: [], order: undefined };
    }
    const isSameOrder =
        previous.length === next.length &&
        next.every((c, i) => c.id === previous[i].id);
    if (isSameOrder) {
        return {
            changed: next.filter((c, i) => c !== previous[i]),
            order: undefined
        };
    }
    const known = new Set(previous);
    return {
        changed: next.filter((c) => !known.has(c)),
        order: next.map((c) => c.id)
    };
}

export function diffBankViews(previous: BankViews, next: BankViews): ViewDiff {
    return {
        presets: diffElements(
            previous.presets,
            next.presets,
            previous.presetOrder,
            next.presetOrder
        ),
        instruments: diffElements(
            previous.instruments,
            next.instruments,
            previous.instrumentOrder,
            next.instrumentOrder
        ),
        samples: diffElements(
            previous.samples,
            next.samples,
            previous.sampleOrder,
            next.sampleOrder
        ),
        defaultModulators:
            previous.defaultModulators === next.defaultModulators
                ? undefined
                : next.defaultModulators,
        customCurves: diffCurves(previous.customCurves, next.customCurves)
    };
}

/**
 * True when nothing of that kind changed.
 */
export function isElementDiffEmpty(diff: ElementDiff<unknown>) {
    return (
        diff.changed.length === 0 &&
        diff.removed.length === 0 &&
        diff.order === undefined
    );
}
