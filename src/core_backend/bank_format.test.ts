import { afterEach, describe, expect, it, vi } from "vitest";
import { EmptySample, GeneratorTypes } from "spessasynth_core";
import {
    createTestHost,
    createTestSession,
    expectMirrorUpToDate,
    expectViewsUpToDate,
    getMirror
} from "../test_utils/bank_fixture.ts";
import { createMonoFLAC } from "../test_utils/test_flac.ts";
import { CreateSampleAction } from "../menu_list/create_actions/create_sample_action.ts";
import { BankSession } from "./bank_session.ts";
import { loadSoundBank } from "./load_sound_bank.ts";
import { SetBankFormatAction } from "./set_bank_format_action.ts";
import type { SaveFileHandle } from "./persistence.ts";
import { resolveWriteFormat } from "./persistence.ts";
import { EditPresetAction } from "../preset_editor/bottom_bar/edit_preset_action.ts";

/**
 * Opens what the mirror of a test session writes as SFe, after `edit` changed the mirror.
 */
function openAsSFe(edit?: (session: BankSession) => void) {
    const source = createTestSession();
    edit?.(source);
    const file = getMirror(source).bank.writeSFe();
    return new BankSession(createTestHost().client, loadSoundBank(file));
}

function stubSaveFile(name: string) {
    const handle: SaveFileHandle = {
        name,
        createWritable: () =>
            Promise.resolve({
                write: () => Promise.resolve(),
                close: () => Promise.resolve()
            })
    };
    vi.stubGlobal("showSaveFilePicker", () => Promise.resolve(handle));
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("detectBankFormat", () => {
    it("opens an SF2 bank in SF2 mode", () => {
        const session = createTestSession();
        expect(session.document.format).toBe("sf2");
        expect(session.store.getSnapshot().format).toBe("sf2");
    });

    it("opens an SFe file in SFe mode, even without SFe generators", () => {
        expect(openAsSFe().document.format).toBe("sfe");
    });

    it("opens a bank with SFe generators in SFe mode", () => {
        const session = openAsSFe((source) => {
            getMirror(source).bank.instruments[0].zones[0].setGenerator(
                GeneratorTypes.delayVoice,
                -1200
            );
        });
        expect(session.document.format).toBe("sfe");
    });
});

describe("SetBankFormatAction", () => {
    it("switches the format through the history and marks the bank dirty", () => {
        const session = createTestSession();
        const doFocus = session.history.do([
            new SetBankFormatAction("sf2", "sfe")
        ]);
        expect(doFocus).toBeUndefined();
        expect(session.store.getSnapshot().format).toBe("sfe");
        expect(session.history.isDirty).toBe(true);
        expect(session.history.state.undoLabel).toBe("changeFormat");
        expectViewsUpToDate(session);
        expectMirrorUpToDate(session);

        // An undo shows the overview, where the format is picked
        expect(session.history.undo()).toBe("info");
        expect(session.document.format).toBe("sf2");
        expect(session.store.getSnapshot().format).toBe("sf2");
        expect(session.history.isDirty).toBe(false);

        expect(session.history.redo()).toBe("info");
        expect(session.store.getSnapshot().format).toBe("sfe");
    });

    it("leaves SFe data in the bank when switching to SF2", () => {
        const session = openAsSFe((source) => {
            getMirror(source).bank.instruments[0].zones[0].setGenerator(
                GeneratorTypes.delayVoice,
                -1200
            );
        });
        session.history.do([new SetBankFormatAction("sfe", "sf2")]);
        const zone = session.document.instruments
            .flatMap((i) => i.zones)
            .find((z) => z.getGenerator(GeneratorTypes.delayVoice, 0) !== 0);
        expect(zone).toBeDefined();
    });
});

describe("resolveWriteFormat", () => {
    it("saves auto as SFe in SFe mode", () => {
        expect(resolveWriteFormat("auto", "sf2", "sfe")).toBe("sfe");
        expect(resolveWriteFormat("auto", "dls", "sfe")).toBe("sfe");
    });

    it("keeps the last format in SF2 mode, but not SFe", () => {
        expect(resolveWriteFormat("auto", "sf3", "sf2")).toBe("sf3");
        expect(resolveWriteFormat("auto", "dls", "sf2")).toBe("dls");
        expect(resolveWriteFormat("auto", "sfe", "sf2")).toBe("sf2");
    });

    it("writes an explicit format in either mode", () => {
        expect(resolveWriteFormat("sf2", "sfe", "sfe")).toBe("sf2");
        expect(resolveWriteFormat("sfe", "sf2", "sf2")).toBe("sfe");
    });
});

describe("saving as SFe", () => {
    it("puts the bank in SFe mode and keeps it saved", async () => {
        const session = createTestSession();
        stubSaveFile("bank.sf4");
        await session.save("sfe", "x");
        expect(session.document.format).toBe("sfe");
        expect(session.history.state.undoLabel).toBe("changeFormat");
        expect(session.history.isDirty).toBe(false);
    });

    it("leaves the format alone when the file cannot be written", async () => {
        const session = createTestSession();
        const handle: SaveFileHandle = {
            name: "bank.sf4",
            createWritable: () => Promise.reject(new Error("Disk full"))
        };
        vi.stubGlobal("showSaveFilePicker", () => Promise.resolve(handle));
        await expect(session.save("sfe", "x")).rejects.toThrow("Disk full");
        expect(session.document.format).toBe("sf2");
        expect(session.history.canUndo).toBe(false);
    });

    it("keeps an edit made while the SFe file is written unsaved", async () => {
        const session = createTestSession();
        const [preset] = session.document.presets;
        const handle: SaveFileHandle = {
            name: "bank.sf4",
            createWritable: () => {
                session.history.do([
                    new EditPresetAction(preset, "program", preset.program, 5)
                ]);
                return Promise.resolve({
                    write: () => Promise.resolve(),
                    close: () => Promise.resolve()
                });
            }
        };
        vi.stubGlobal("showSaveFilePicker", () => Promise.resolve(handle));
        await session.save("sfe", "x");
        expect(session.document.format).toBe("sfe");
        expect(session.history.isDirty).toBe(true);
    });

    it("leaves the format alone for other saves", async () => {
        const session = createTestSession();
        stubSaveFile("bank.sf2");
        await session.save("sf2", "x");
        expect(session.document.format).toBe("sf2");
        expect(session.history.canUndo).toBe(false);
    });
});

/**
 * Opens an SF3 file that holds only FLAC samples.
 */
function openFLACBank() {
    const { bank } = getMirror(createTestSession());
    for (const sample of bank.samples) {
        sample.setRawData(createMonoFLAC(), 40);
    }
    const file = bank.writeSF3();
    return new BankSession(createTestHost().client, loadSoundBank(file));
}

describe("SF3 banks with FLAC samples", () => {
    it("stay SF3, and ask what to do with the samples", async () => {
        const session = openFLACBank();
        expect(session.hasCompressedSamples()).toBe(false);
        expect(session.getFileFormat("auto")).toBe("sf3");
        expect(session.hasUncommonSF3Samples("auto")).toBe(true);
        stubSaveFile("bank.sf3");
        await session.save("auto", "x", undefined, "keep");
        expect(session.getFileFormat("auto")).toBe("sf3");
        expect(session.hasUncommonSF3Samples("auto")).toBe(false);
    });

    it("become SF2 once all samples are converted", async () => {
        const session = openFLACBank();
        const names = new Array<string | undefined>();
        vi.stubGlobal(
            "showSaveFilePicker",
            (options: { suggestedName?: string }) => {
                names.push(options.suggestedName);
                return Promise.reject(new Error("Canceled"));
            }
        );
        await expect(
            session.save("auto", "x", undefined, "convert")
        ).rejects.toThrow("Canceled");
        expect(names[0]).toMatch(/\.sf2$/);

        stubSaveFile("bank.sf2");
        await session.save("auto", "x", undefined, "convert");
        const formats = session.document.samples.map((s) =>
            session.getSampleFormat(s)
        );
        expect(new Set(formats)).toEqual(new Set(["s16le"]));
        expect(session.getFileFormat("auto")).toBe("sf2");
    });

    it("are not made by an import into an SF2 bank", () => {
        const session = createTestSession();
        const sample = new EmptySample();
        sample.setRawData(createMonoFLAC(), 40);
        session.history.do([new CreateSampleAction(sample)]);
        expect(session.getFileFormat("auto")).toBe("sf2");
        expect(session.hasUncommonSF3Samples("auto")).toBe(false);
    });
});
