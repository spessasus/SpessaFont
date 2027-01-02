// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { AudioFiles, EmptySample, GeneratorTypes } from "spessasynth_core";
import { SetBankFormatAction } from "../core_backend/set_bank_format_action.ts";
import { getSF2DefaultModulators } from "../core_backend/sf2_default_modulators.ts";
import { renderHook } from "@testing-library/react";
import toast from "react-hot-toast";
import { createTestSession, publishSetUp } from "../test_utils/bank_fixture.ts";
import { CreateSampleAction } from "../menu_list/create_actions/create_sample_action.ts";
import { create24BitFLAC } from "../test_utils/test_flac.ts";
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
        setLongCopyright(session);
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
        expect(getFirstQuestion("sfe", setLongCopyright)).toBeUndefined();
    });

    it("warns about 24-bit samples on an SF2 save, but not on an SFe or SF3 save", () => {
        expect(getFirstQuestion("sf2", set24BitSample)).toBe(
            "menuBarLocale.file.warnBitDepth"
        );
        expect(getFirstQuestion("sfe", set24BitSample)).toBeUndefined();
        // Compressing every sample is what the user asked for
        expect(getFirstQuestion("sf3", set24BitSample)).toBeUndefined();
    });
});

/**
 * Presses an answer of the question on screen.
 */
function answerLast(label: string) {
    const question = vi.mocked(showToastDialog).mock.calls.at(-1)?.[0];
    const button = question?.buttons.find((b) => b.label === label);
    if (!button?.onClick) {
        throw new Error(`There is no ${label} button.`);
    }
    button.onClick();
}

describe("useSaveBank while the bank changes", () => {
    it("asks about SFe data when the bank leaves SFe mode during a question", async () => {
        const session = createTestSession();
        session.history.do([new SetBankFormatAction("sf2", "sfe")]);
        session.document.instruments[0].zones[0].setGenerator(
            GeneratorTypes.delayVoice,
            -1200
        );
        session.document.bank.soundBankInfo.subject = "Subject";
        publishSetUp(session);
        const picker = vi.fn(() => Promise.resolve(createHandle("bank.sf2")));
        vi.stubGlobal("showSaveFilePicker", picker);
        vi.mocked(showToastDialog).mockClear();
        const { result } = renderHook(() => useSaveBank());

        const saving = result.current(session, "auto");
        expect(getQuestions()).toEqual(["menuBarLocale.file.warnSubject"]);
        session.history.do([new SetBankFormatAction("sfe", "sf2")]);
        answerLast("yes");
        await vi.waitFor(() => {
            expect(getQuestions()).toHaveLength(2);
        });
        expect(getQuestions()[1]).toBe("menuBarLocale.file.warnSFeData");
        answerLast("no");
        expect(await saving).toBe("canceled");
        expect(picker).not.toHaveBeenCalled();
    });

    it("asks about each warning only once", async () => {
        const session = createTestSession();
        setLongCopyright(session);
        session.document.bank.soundBankInfo.subject = "Subject";
        vi.stubGlobal("showSaveFilePicker", () =>
            Promise.resolve(createHandle("bank.sf2"))
        );
        vi.mocked(showToastDialog).mockClear();
        const { result } = renderHook(() => useSaveBank());
        const saving = result.current(session, "sf2");
        answerLast("yes");
        await vi.waitFor(() => {
            expect(getQuestions()).toHaveLength(2);
        });
        answerLast("yes");
        expect(await saving).toBe("saved");
        expect(new Set(getQuestions()).size).toBe(2);
        expect(getQuestions()).toHaveLength(2);
    });
});

/**
 * A bank saved as SF3, with a 24-bit FLAC sample added since.
 */
async function createSF3Session() {
    const session = createTestSession();
    vi.stubGlobal("showSaveFilePicker", () =>
        Promise.resolve(createHandle("bank.sf3"))
    );
    await session.save("sf3", "x");
    const sample = new EmptySample();
    sample.name = "FLAC";
    sample.sampleRate = 44_100;
    sample.setRawData(create24BitFLAC(), 40);
    session.history.do([new CreateSampleAction(sample)]);
    vi.mocked(showToastDialog).mockClear();
    const { result } = renderHook(() => useSaveBank());
    return { session, sample, save: result.current };
}

const getQuestions = () =>
    vi.mocked(showToastDialog).mock.calls.map(([{ content }]) => content);

describe("useSaveBank with FLAC samples in an SF3 bank", () => {
    const QUESTION = "menuBarLocale.file.uncommonSF3";

    it("keeps them on request, and asks only once", async () => {
        const { session, sample, save } = await createSF3Session();
        const first = save(session, "auto");
        answerLast("menuBarLocale.file.keepCompressed");
        expect(await first).toBe("saved");
        expect(session.getSampleFormat(sample)).toBe("flac24");
        expect(await save(session, "auto")).toBe("saved");
        // The bit depth stays, so there is no warning about it
        expect(getQuestions()).toEqual([QUESTION]);
    });

    it("converts only them on request, and undo brings them back", async () => {
        const { session, sample, save } = await createSF3Session();
        const vorbis = session.document.samples.find((s) => s !== sample);
        if (!vorbis) {
            throw new Error("There is no other sample.");
        }
        const saving = save(session, "auto");
        answerLast("menuBarLocale.file.convertTo16Bit");
        expect(await saving).toBe("saved");
        expect(session.getSampleFormat(sample)).toBe("s16le");
        expect(session.getSampleFormat(vorbis)).toBe("vorbis");
        expect(session.store.getSnapshot().history.isDirty).toBe(false);
        session.history.undo();
        expect(session.getSampleFormat(sample)).toBe("flac24");
    });

    it("saves nothing when canceled, and asks again", async () => {
        const { session, save } = await createSF3Session();
        for (let i = 0; i < 2; i++) {
            const saving = save(session, "auto");
            answerLast("contextMenu.cancel");
            expect(await saving).toBe("canceled");
        }
        expect(getQuestions()).toEqual([QUESTION, QUESTION]);
    });

    it("does not ask before an SFe save", async () => {
        const { session, save } = await createSF3Session();
        expect(await save(session, "sfe")).toBe("saved");
        expect(getQuestions()).toEqual([]);
    });
});
