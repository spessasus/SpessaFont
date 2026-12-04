import toast from "react-hot-toast";
import type { TFunction } from "i18next";
import type { BankSession } from "../core_backend/bank_session.ts";
import { createRemoveUnusedActions } from "../core_backend/bank_maintenance.ts";

/**
 * Removes what nothing in the bank uses and says how much it was. Shared by the edit menu and the
 * bank check. It ignores the focus hint, so the shown element only changes if it was removed.
 */
export function removeUnusedElements(session: BankSession, t: TFunction) {
    const { actions, instrumentCount, sampleCount, curveCount } =
        createRemoveUnusedActions(session);
    if (actions.length === 0) {
        toast(t("soundBankLocale.nothingToRemove"));
        return;
    }
    session.history.do(actions);
    const counts = { instruments: instrumentCount, samples: sampleCount };
    toast.success(
        // Most banks have no unused curves, and SF2 mode does not show them at all
        curveCount > 0
            ? t("soundBankLocale.removedElementsAndCurves", {
                  ...counts,
                  curves: curveCount
              })
            : t("soundBankLocale.removedElements", counts)
    );
}
