import type { CustomCurve } from "spessasynth_core";
import type { HistoryAction } from "../core_backend/history.ts";
import type { BankDocument } from "../core_backend/bank_document.ts";
import type { ChangeSet } from "../core_backend/change_set.ts";

/**
 * Adds a curve that no modulator uses yet, from the overview's curve list.
 */
export class CreateCustomCurveAction implements HistoryAction {
    private readonly curve;

    public readonly label = "addCurve";

    public constructor(curve: CustomCurve) {
        this.curve = curve;
    }

    public do(document: BankDocument, changes: ChangeSet) {
        document.addCustomCurves([this.curve], changes);
        changes.focusOn("info");
    }

    public undo(document: BankDocument, changes: ChangeSet) {
        document.removeCustomCurves([this.curve], changes);
        changes.focusOn("info");
    }
}
