import type { CustomCurve, CustomCurvePoint } from "spessasynth_core";
import type { HistoryAction } from "../core_backend/history.ts";
import type { BankDocument } from "../core_backend/bank_document.ts";
import type { BankEditView } from "../core_backend/bank_view.ts";
import type { ChangeSet } from "../core_backend/change_set.ts";

interface CurveState {
    readonly name: string;
    readonly points: readonly Readonly<CustomCurvePoint>[];
}

/**
 * Changes the points or the name of a custom curve, for every modulator that uses it.
 */
export class EditCustomCurveAction implements HistoryAction {
    private readonly curve;
    private readonly before: CurveState;
    private readonly after: CurveState;
    private readonly shownView;

    public readonly label = "editCurve";

    /**
     * @param curve the bank's curve
     * @param change what to change
     * @param shownView the view the curve is edited from. An undo shows it again, not the first
     * of the many elements that can use the curve
     */
    public constructor(
        curve: CustomCurve,
        change: Partial<CurveState>,
        shownView: BankEditView
    ) {
        this.curve = curve;
        this.before = { name: curve.name, points: curve.points };
        this.after = { ...this.before, ...change };
        this.shownView = shownView;
    }

    private apply({ name, points }: CurveState, changes: ChangeSet) {
        // The points first, as invalid ones throw and the curve then keeps its name too
        if (this.before.points !== this.after.points) {
            this.curve.setPoints(points);
        }
        this.curve.name = name;
        changes.touchCurves();
        changes.focusOn(this.shownView);
    }

    public do(_document: BankDocument, changes: ChangeSet) {
        this.apply(this.after, changes);
    }

    public undo(_document: BankDocument, changes: ChangeSet) {
        this.apply(this.before, changes);
    }
}
