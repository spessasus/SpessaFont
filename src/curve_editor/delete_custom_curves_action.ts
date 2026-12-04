import type { CustomCurve } from "spessasynth_core";
import type { HistoryAction } from "../core_backend/history.ts";
import type { BankDocument } from "../core_backend/bank_document.ts";
import type { ChangeSet } from "../core_backend/change_set.ts";

/**
 * Deletes curves that no modulator uses. A file with a modulator whose curve is missing cannot
 * be written.
 */
export class DeleteCustomCurvesAction implements HistoryAction {
    private readonly curves;
    // The whole list, so an undo puts each curve back where it was
    private before = new Array<CustomCurve>();

    public readonly label = "deleteCurve";

    public constructor(curves: readonly CustomCurve[]) {
        this.curves = curves;
    }

    public do(document: BankDocument, changes: ChangeSet) {
        this.before = [...document.bank.customCurves];
        document.removeCustomCurves(this.curves, changes);
        changes.focusOn("info");
    }

    public undo(document: BankDocument, changes: ChangeSet) {
        document.restoreCustomCurves(this.before, changes);
        changes.focusOn("info");
    }
}
