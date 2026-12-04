import type { BankSession } from "../core_backend/bank_session.ts";
import { useBankSnapshot } from "../hooks/use_bank_snapshot.ts";
import { countCurveUses } from "./curve_uses.ts";

/**
 * How many modulators of the bank use each custom curve, by the curve's view id.
 */
export function useCurveUses({ store }: BankSession) {
    // One by one, as an edit of a curve changes none of them and then nothing is counted again
    const presets = useBankSnapshot(store, (s) => s.views.presets);
    const instruments = useBankSnapshot(store, (s) => s.views.instruments);
    const defaultModulators = useBankSnapshot(
        store,
        (s) => s.views.defaultModulators
    );
    return countCurveUses({ presets, instruments, defaultModulators });
}
