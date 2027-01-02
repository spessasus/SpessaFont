import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import type { BankSession } from "../core_backend/bank_session.ts";
import {
    SaveError,
    type SaveFormat,
    type UncommonSF3Choice
} from "../core_backend/persistence.ts";
import { showToastDialog } from "../toasts/show_toast_dialog.tsx";
import { yieldToPaint } from "../utils/yield_to_paint.ts";
import { logError } from "../utils/core_utils.ts";
import { hasSFeOnlyData } from "../core_backend/sfe_data.ts";
import { hasBankNumbersLostInSF2 } from "../core_backend/sf2_bank_numbers.ts";
import { hasCutInfoText } from "../core_backend/sf2_text.ts";
import { getDLSLosses } from "../core_backend/dls_data.ts";
import { hasOwnDefaultModulators } from "../core_backend/resonance_compensation.ts";

const FORMAT_NAMES = {
    sf2: "SF2",
    sf3: "SF3",
    dls: "DLS",
    sfe: "SFe"
} as const;

const FAILURE_KEYS = {
    encoderUnavailable: "loadingAndSaving.encoderUnavailable"
} as const;

const DLS_LOSS_KEYS = {
    stereoLinks: "menuBarLocale.file.dlsLossStereoLinks",
    unusedInstruments: "menuBarLocale.file.dlsLossUnusedInstruments",
    defaultModulators: "menuBarLocale.file.dlsLossDefaultModulators"
} as const;

/**
 * How a save ended. "canceled" means a warning was declined, the file picker closed, the bank
 * closed, or another save of it was running.
 */
export type SaveResult = "saved" | "canceled" | "failed";

/**
 * Asks a question and resolves to the value of the answer, or undefined when the bank closes,
 * which takes the question away.
 */
function ask<T>(
    session: BankSession,
    content: string,
    answers: readonly { readonly label: string; readonly value: T }[]
) {
    return new Promise<T | undefined>((resolve) => {
        const { closeSignal } = session;
        if (closeSignal.aborted) {
            resolve(undefined);
            return;
        }
        const answered = new AbortController();
        const toastId = showToastDialog({
            content,
            buttons: answers.map(({ label, value }) => ({
                label,
                onClick: () => {
                    answered.abort();
                    resolve(value);
                }
            }))
        });
        closeSignal.addEventListener(
            "abort",
            () => {
                toast.dismiss(toastId);
                resolve(undefined);
            },
            { once: true, signal: answered.signal }
        );
    });
}

/**
 * Saves a bank with its warnings and toasts, and resolves to how it went.
 */
export function useSaveBank() {
    const { t } = useTranslation();

    const performSave = async (
        session: BankSession,
        format: SaveFormat,
        uncommonSF3Samples?: UncommonSF3Choice
    ): Promise<SaveResult> => {
        const wasSFe = session.document.format === "sfe";
        const id = toast.loading(t("loadingAndSaving.savingSoundBank"));
        // Encoding blocks the main thread, so let the toast show first
        await yieldToPaint();
        try {
            await session.save(
                format,
                t("bankInfo.unnamed"),
                (progress) => {
                    toast.loading(
                        t("loadingAndSaving.writingSamplesProgress", {
                            percent: Math.floor(progress * 10_000) / 100
                        }),
                        { id }
                    );
                },
                uncommonSF3Samples
            );
        } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") {
                // The user closed the file picker, or the bank
                toast.dismiss(id);
                return "canceled";
            }
            logError("Failed to save the sound bank.", error);
            const failure =
                error instanceof SaveError ? error.failure : undefined;
            // The details first, so the summary ends up below them
            toast.error(failure ? t(FAILURE_KEYS[failure]) : String(error));
            toast.error(t("loadingAndSaving.writingFailed"), { id });
            return "failed";
        }
        toast.success(t("loadingAndSaving.savedSuccessfully"), { id });
        if (!wasSFe && session.document.format === "sfe") {
            toast(t("bankInfo.format.switchedOnSave"));
        }
        return "saved";
    };

    const getWarnings = (session: BankSession, format: SaveFormat) => {
        const target = session.getWriteFormat(format);
        const { bank } = session.document;
        const warnings = new Array<string>();
        if (target !== "sfe" && hasSFeOnlyData(bank)) {
            warnings.push(
                t("menuBarLocale.file.warnSFeData", {
                    format: FORMAT_NAMES[target]
                })
            );
        }
        if (
            (target === "sf2" || target === "sf3") &&
            hasBankNumbersLostInSF2(bank)
        ) {
            warnings.push(
                t("menuBarLocale.file.warnBankNumbers", {
                    format: FORMAT_NAMES[target]
                })
            );
        }
        if (target === "dls") {
            const losses = getDLSLosses(bank);
            if (losses.length > 0) {
                warnings.push(
                    t("menuBarLocale.file.warnDLS", {
                        losses: losses
                            .map((loss) => t(DLS_LOSS_KEYS[loss]))
                            .join(", ")
                    })
                );
            }
        }
        // SF2 has no subject chunk, core's writer adds the subject to the comment
        if (target !== "dls" && bank.soundBankInfo.subject?.trim()) {
            warnings.push(
                t("menuBarLocale.file.warnSubject", {
                    format: FORMAT_NAMES[target]
                })
            );
        }
        // A DLS save leaves them out, which its own warning says
        if (
            target !== "dls" &&
            hasOwnDefaultModulators(bank.defaultModulators)
        ) {
            warnings.push(t("menuBarLocale.file.warnDefaultModulators"));
        }
        if (format === "sf2" && session.hasCompressedSamples()) {
            warnings.push(t("menuBarLocale.file.warnSF2"));
        }
        if (session.has24BitSamples) {
            warnings.push(t("menuBarLocale.file.warn24Bit"));
        }
        if (session.willCutBitDepth(format)) {
            warnings.push(
                t("menuBarLocale.file.warnBitDepth", {
                    format: FORMAT_NAMES[target]
                })
            );
        }
        // SFe files store any length, and DLS files too
        if (
            (target === "sf2" || target === "sf3") &&
            hasCutInfoText(bank.soundBankInfo)
        ) {
            warnings.push(
                t("menuBarLocale.file.warnTextCut", {
                    format: FORMAT_NAMES[target]
                })
            );
        }
        return warnings;
    };

    /**
     * Asks about each warning in turn, then what to do with the samples few programs play in an
     * SF3 file, and saves once all of them are answered. The bank can change while a question is
     * open, so each answer checks the warnings again and only new ones are asked.
     */
    const confirmAndSave = async (
        session: BankSession,
        format: SaveFormat
    ): Promise<SaveResult> => {
        const confirmed = new Set<string>();
        let choice: UncommonSF3Choice | undefined;
        for (;;) {
            const warning = getWarnings(session, format).find(
                (w) => !confirmed.has(w)
            );
            if (warning !== undefined) {
                const isConfirmed = await ask(session, warning, [
                    { label: t("yes"), value: true },
                    { label: t("no"), value: false }
                ]);
                if (!isConfirmed) {
                    return "canceled";
                }
                confirmed.add(warning);
                continue;
            }
            if (choice || !session.hasUncommonSF3Samples(format)) {
                return performSave(session, format, choice);
            }
            choice = await ask<UncommonSF3Choice | undefined>(
                session,
                t("menuBarLocale.file.uncommonSF3"),
                [
                    {
                        label: t("menuBarLocale.file.keepCompressed"),
                        value: "keep"
                    },
                    {
                        label: t("menuBarLocale.file.convertTo16Bit"),
                        value: "convert"
                    },
                    { label: t("contextMenu.cancel"), value: undefined }
                ]
            );
            if (!choice) {
                return "canceled";
            }
        }
    };

    return async (
        session: BankSession,
        format: SaveFormat
    ): Promise<SaveResult> => {
        // One save of a bank at a time, a second click would stack its questions
        const release = session.reserveSave();
        if (!release) {
            toast(t("loadingAndSaving.saveRunning"));
            return "canceled";
        }
        const result = await confirmAndSave(session, format);
        release();
        return result;
    };
}
