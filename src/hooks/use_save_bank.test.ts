// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { AudioFiles } from "spessasynth_core";
import { getSF2DefaultModulators } from "../core_backend/sf2_default_modulators.ts";
import { renderHook } from "@testing-library/react";
import toast from "react-hot-toast";
import { createTestSession, publishSetUp } from "../test_utils/bank_fixture.ts";
import type { SaveFormat } from "../core_backend/persistence.ts";
import type { BankSession } from "../core_backend/bank_session.ts";
import { showToastDialog } from "../toasts/show_toast_dialog.tsx";
import { useSaveBank } from "./use_save_bank.ts";

vi.mock(
    "../core_backend/encode_vorbis.ts",
    () => import("../test_utils/test_vorbis.ts")
);
vi.mock("../toasts/show_toast_dialog.tsx", () => ({
    showToastDialog: vi.fn(() => "question")
}));

/**
 * The question a save of a new bank shows first, after `change` set it up.
 */
function getFirstQuestion(
    format: SaveFormat,
    change: (session: BankSession) => void
) {
    vi.stubGlobal("showSaveFilePicker", () =>
        Promise.resolve(createHandle("bank"))
    );
    const { result } = renderHook(() => useSaveBank());
    const session = createTestSession();
    change(session);
    vi.mocked(showToastDialog).mockClear();
    void result.current(session, format);
    session.close();
    return vi.mocked(showToastDialog).mock.calls[0]?.[0].content;
}

function setLongCopyright(session: BankSession) {
    // Two bytes each in UTF-8, so 128 of them do not fit in 255 bytes
    session.document.bank.soundBankInfo.copyright = "ż".repeat(128);
}

function set24BitSample(session: BankSession) {
    const wav = AudioFiles.writeWAV([new Float32Array(16)], 44_100, {
        format: "s24le"
    });
    session.document.samples[0].setRawData(new Uint8Array(wav), 16);
    publishSetUp(session);
}

function createHandle(name: string) {
    return {
        name,
        createWritable: () =>
            Promise.resolve({
                write: () => Promise.resolve(),
                close: () => Promise.resolve()
            })
    };
}

describe("useSaveBank", () => {
    it("asks once per bank, and closing the bank takes the question away", async () => {
        const session = createTestSession();
        session.document.bank.presets[0].name = "Żaba";
        const picker = vi.fn(() => Promise.resolve(createHandle("bank.sf2")));
        vi.stubGlobal("showSaveFilePicker", picker);
        const dismiss = vi.spyOn(toast, "dismiss");
        const { result } = renderHook(() => useSaveBank());

        const first = result.current(session, "sf2");
        expect(await result.current(session, "sf2")).toBe("canceled");
        expect(showToastDialog).toHaveBeenCalledTimes(1);

        session.close();
        expect(await first).toBe("canceled");
        expect(dismiss).toHaveBeenCalledWith("question");
        expect(picker).not.toHaveBeenCalled();
    });

    it("warns about compressed samples on an SF2 save after an SF3 save", async () => {
        const session = createTestSession();
        vi.stubGlobal("showSaveFilePicker", () =>
            Promise.resolve(createHandle("bank.sf3"))
        );
        await session.save("sf3", "x");
        vi.mocked(showToastDialog).mockClear();
        const { result } = renderHook(() => useSaveBank());

        void result.current(session, "sf2");

        expect(showToastDialog).toHaveBeenCalledWith(
            expect.objectContaining({
                content: "menuBarLocale.file.warnSF2"
            })
        );
        session.close();
    });

    it("warns about a subject on an SF2 save but not on a DLS save, which keeps it", () => {
        vi.stubGlobal("showSaveFilePicker", () =>
            Promise.resolve(createHandle("bank"))
        );
        const { result } = renderHook(() => useSaveBank());
        // The questions come one after another, so only the first one shows at once
        const firstQuestion = (format: "sf2" | "dls") => {
            const session = createTestSession();
            session.document.bank.soundBankInfo.subject = "Pianos";
            vi.mocked(showToastDialog).mockClear();
            void result.current(session, format);
            session.close();
            return vi.mocked(showToastDialog).mock.calls[0]?.[0].content;
        };

        expect(firstQuestion("sf2")).toBe("menuBarLocale.file.warnSubject");
        expect(firstQuestion("dls")).not.toBe("menuBarLocale.file.warnSubject");
    });

    it("warns about edited default modulators on an SF2 save", () => {
        const session = createTestSession();
        const { bank } = session.document;
        // As an edit in SF2 mode leaves them, without the hidden ones SF2 does not get back
        bank.defaultModulators = getSF2DefaultModulators(
            bank.defaultModulators.slice(1)
        );
        vi.stubGlobal("showSaveFilePicker", () =>
            Promise.resolve(createHandle("bank.sf2"))
        );
        vi.mocked(showToastDialog).mockClear();
        const { result } = renderHook(() => useSaveBank());

        void result.current(session, "sf2");

        expect(showToastDialog).toHaveBeenCalledWith(
            expect.objectContaining({
                content: "menuBarLocale.file.warnDefaultModulators"
            })
        );
        session.close();
    });
    it("warns about bank details that an SF2 save cuts, but not on an SFe save", () => {
        expect(getFirstQuestion("sf2", setLongCopyright)).toBe(
            "menuBarLocale.file.warnTextCut"
        );
        expect(getFirstQuestion("sf4", setLongCopyright)).toBeUndefined();
    });

    it("warns about 24-bit samples on an SF2 save, but not on an SFe or SF3 save", () => {
        expect(getFirstQuestion("sf2", set24BitSample)).toBe(
            "menuBarLocale.file.warnBitDepth"
        );
        expect(getFirstQuestion("sf4", set24BitSample)).toBeUndefined();
        // Compressing every sample is what the user asked for
        expect(getFirstQuestion("sf3", set24BitSample)).toBeUndefined();
    });
});
