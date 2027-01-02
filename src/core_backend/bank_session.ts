import type { BasicSample, ProgressFunction } from "spessasynth_core";
import { getObjectId } from "../utils/object_id.ts";
import { SOFTWARE_NAME } from "../utils/software_name.ts";
import type { MirrorTarget } from "../synth_host/bank_mirror.ts";
import { BankDocument } from "./bank_document.ts";
import { type LoadedBank, loadNewBank } from "./load_sound_bank.ts";
import { MirrorSync } from "./mirror_sync.ts";
import type { SampleDataSource } from "./sample_data_source.ts";
import type { SynthClient } from "./synth_client.ts";
import { BankStore } from "./bank_store.ts";
import { HistoryManager } from "./history.ts";
import { ChangeSet } from "./change_set.ts";
import type { SampleView } from "./entity_views.ts";
import {
    FILE_EXTENSIONS,
    getFileFormat,
    pickSaveFile,
    resolveWriteFormat,
    SaveError,
    type SaveFileHandle,
    type SaveFormat,
    type UncommonSF3Choice,
    writeFile
} from "./persistence.ts";
import type {
    ConversionReport,
    SampleConversionKind,
    SampleCopyRef
} from "../synth_host/protocol.ts";
import {
    ConvertSamplesAction,
    type SampleConversion
} from "./convert_samples_action.ts";
import { SetBankFormatAction } from "./set_bank_format_action.ts";
import {
    isCompressedFormat,
    isOver16BitFormat,
    isUncommonSF3Format,
    type SampleFormat
} from "./sample_data.ts";

let nextSessionId = 1;

/**
 * Where a pasted or duplicated sample's data comes from, and how that data is stored.
 */
export interface SampleDataCopy {
    readonly ref: SampleCopyRef;
    readonly format: SampleFormat;
}

/**
 * One open sound bank: the document, its store and history, its mirror in the synthesizer host,
 * and where it was last saved.
 */
export class BankSession implements SampleDataSource {
    private saveHandle: SaveFileHandle | undefined;
    private readonly closeController = new AbortController();
    /**
     * The save running now, which the next one waits for.
     */
    private runningSave: Promise<void> = Promise.resolve();
    private isSaveReserved = false;
    private hasUnsaved24BitData: boolean;
    /**
     * Set once a save kept them on request, so the next one does not ask again.
     */
    private keepsUncommonSF3Samples = false;
    private readonly client: SynthClient;
    private readonly unsubscribeSync: () => void;
    private readonly mirrorSync: MirrorSync;
    public readonly id = nextSessionId++;
    public readonly document: BankDocument;
    public readonly store: BankStore;
    public readonly history: HistoryManager;
    /**
     * Resolves once the host has loaded the bank's mirror, and rejects when it could not, in
     * which case the bank cannot play or be saved.
     */
    public readonly opened: Promise<undefined>;
    /**
     * Samples whose data core cannot play (a stereo WAV file, a broken one), which play as silence.
     */
    public readonly undecodableSampleCount: number;

    /**
     * @param client the synthesizer host, which keeps this bank's mirror
     * @param loaded the loaded bank and its file, or undefined to start a new one
     */
    public constructor(
        client: SynthClient,
        loaded: LoadedBank = loadNewBank()
    ) {
        const { bank, file, sampleFormats } = loaded;
        this.client = client;
        this.hasUnsaved24BitData = loaded.has24BitSamples;
        this.undecodableSampleCount = Array.from(sampleFormats.values()).filter(
            (format) => format === "other"
        ).length;
        // The mirror pairs the elements by index, so it is opened before the document sorts them
        let size = 0;
        for (const element of [...bank.presets, ...bank.instruments]) {
            for (const zone of [element.globalZone, ...element.zones]) {
                size += 1 + zone.generators.length + zone.modulators.length;
            }
        }
        this.opened = client.openBank(
            this.id,
            file,
            {
                presets: bank.presets.map((p) => getObjectId(p)),
                instruments: bank.instruments.map((i) => getObjectId(i)),
                samples: bank.samples.map((s) => getObjectId(s)),
                curves: bank.customCurves.map((c) => getObjectId(c))
            },
            size
        );
        try {
            this.document = new BankDocument(bank);
            // Core calls an SF3 file SF2, but only an SF3 one holds such samples. An SF3 file with
            // only 16-bit samples opens as SF2, though its version says 3, as an SF2 file holds
            // the same audio
            const isSF3 = bank.samples.some((s) => {
                const format = sampleFormats.get(s);
                return (
                    format !== undefined &&
                    (isCompressedFormat(format) || isUncommonSF3Format(format))
                );
            });
            if (isSF3 && this.document.writeFormat === "sf2") {
                this.document.writeFormat = "sf3";
            }
            this.store = new BankStore(this.document, sampleFormats);
            this.mirrorSync = new MirrorSync(
                client,
                this.id,
                this.document,
                this.store
            );
        } catch (error) {
            // Nothing would close the mirror otherwise
            client.closeBank(this.id);
            throw error;
        }
        // Every commit reaches the mirror, including ones made outside the history
        this.unsubscribeSync = this.store.subscribe(() => {
            this.mirrorSync.update();
        });
        this.history = new HistoryManager(this.document, this.store);
    }

    /**
     * Records what the host's conversion changed, for the samples nothing changed during the
     * save (see `SynthHost.write`). The host gave every sample its old data back, so a sample
     * left out (removed, edited, or given new audio meanwhile) stays as the editor has it, and
     * an undo of the conversion does not take back edits made during the save.
     * Returns how many commits it made.
     */
    private recordConversion(
        report: ConversionReport,
        startViews: ReadonlyMap<number, SampleView>
    ) {
        const views = this.store.getSnapshot().views.samples;
        const samples = new Map(
            this.document.samples.map((s) => [getObjectId(s), s])
        );
        const conversions = new Array<SampleConversion>();
        for (const { id, before, after } of report.samples) {
            const sample = samples.get(id);
            const view = views.get(id);
            const isUnchanged =
                view?.audioRevision === startViews.get(id)?.audioRevision &&
                view?.sampleRate === before.sampleRate &&
                view.loopStart === before.loopStart &&
                view.loopEnd === before.loopEnd;
            if (sample && isUnchanged) {
                conversions.push({ sample, before, after });
            }
        }
        const { version } = this.document.bank.soundBankInfo;
        if (conversions.length > 0) {
            this.history.do([
                new ConvertSamplesAction({
                    samples: conversions,
                    beforeSnapshot: report.beforeSnapshot,
                    afterSnapshot: report.afterSnapshot,
                    versionBefore: { ...version },
                    versionAfter: report.versionAfter
                })
            ]);
            return 1;
        }
        const isVersionChanged =
            version.major !== report.versionAfter.major ||
            version.minor !== report.versionAfter.minor;
        if (!isVersionChanged || report.samples.length > 0) {
            return 0;
        }
        // Only the version changed, which is part of the save and no step to undo
        this.document.bank.soundBankInfo.version = { ...report.versionAfter };
        const changes = new ChangeSet();
        changes.touchBankInfo();
        this.store.commit(changes, this.history.state);
        return 1;
    }

    private async performSave(
        format: SaveFormat,
        unnamed: string,
        progressFunction: ProgressFunction | undefined,
        uncommonSF3Samples: UncommonSF3Choice | undefined
    ) {
        const { signal } = this.closeController;
        signal.throwIfAborted();
        const fileFormat = this.getFileFormat(format);
        const extension = FILE_EXTENSIONS[fileFormat];
        const name = `${this.document.getBankName(unnamed)}.${extension}`;
        // An "auto" save whose contents no longer match the file (SF3 data for a .sf2 file)
        // asks for a new file instead of writing over the old one
        const isOtherFormat =
            this.saveHandle !== undefined &&
            !this.saveHandle.name.toLowerCase().endsWith(`.${extension}`);
        const handle = await pickSaveFile(
            name,
            this.saveHandle,
            format !== "auto" || isOtherFormat
        );
        // The tab may have closed while the picker was open
        signal.throwIfAborted();

        let convert: SampleConversionKind | undefined;
        if (format === "sf2") {
            convert = "pcm";
        } else if (format === "sf3") {
            convert = "compressed";
        } else if (fileFormat === "sf3" && uncommonSF3Samples === "convert") {
            // The bank may have switched to SFe while the question was open
            convert = "uncommonSF3";
        }
        const start = this.store.getSnapshot();
        const result = await this.client.write(
            this.id,
            { format: fileFormat, convert, software: SOFTWARE_NAME },
            progressFunction
        );
        // A closed bank records and writes nothing
        signal.throwIfAborted();
        if (!result.binary) {
            throw new SaveError(
                result.error ?? "The bank was not written.",
                result.failure
            );
        }
        let commits = result.conversion
            ? this.recordConversion(result.conversion, start.views.samples)
            : 0;
        this.saveHandle = await writeFile(result.binary, name, handle);
        // SFe mode alone makes a save SFe, so back in SF2 mode the bank saves as it did before
        if (fileFormat !== "sfe") {
            this.document.writeFormat = fileFormat;
        }
        // The file holds everything SFe does now, so the editor shows it all. Recorded only
        // once the file is written, a failed write leaves the format alone
        if (fileFormat === "sfe" && this.document.format !== "sfe") {
            this.history.do([
                new SetBankFormatAction(this.document.format, "sfe")
            ]);
            commits++;
        }
        // Any other change since the save started (an edit, an undo, a merged wheel notch) is
        // not in the file, so it keeps the bank dirty
        const expectedRevision = start.revision + commits;
        const savedPosition = this.history.position;
        this.hasUnsaved24BitData = false;
        if (uncommonSF3Samples === "keep") {
            this.keepsUncommonSF3Samples = true;
        }
        if (this.store.getSnapshot().revision === expectedRevision) {
            this.history.markSaved(savedPosition);
        }
    }

    /**
     * Aborted when the bank closes, which ends its saves and its open save questions.
     */
    public get closeSignal() {
        return this.closeController.signal;
    }

    /**
     * Whether the file the bank came from has 24-bit sample data, which core reads as 16-bit,
     * and no save wrote the bank since.
     */
    public get has24BitSamples() {
        return this.hasUnsaved24BitData;
    }

    /**
     * Gives pasted or duplicated samples (not added yet) the data of their source samples.
     * @param copies each new sample and where its data comes from
     */
    public copySampleData(copies: ReadonlyMap<BasicSample, SampleDataCopy>) {
        for (const [copy, { ref, format }] of copies) {
            this.store.setCopiedSampleFormat(copy, format);
            this.mirrorSync.copyDataOnAdd(copy, ref);
        }
    }

    /**
     * Has the host keep the samples' data as it is now, for pasting later.
     */
    public copyToClipboard(samples: Iterable<BasicSample>) {
        this.client.copyToClipboard(
            this.id,
            Array.from(samples, (s) => getObjectId(s))
        );
    }

    /**
     * Makes this bank the one the synthesizer plays, when its tab is shown.
     */
    public attach() {
        this.client.attach(this.id);
    }

    /**
     * Makes the keyboard play an element of this bank, or its first preset without one.
     */
    public setPreviewTarget(target: MirrorTarget | undefined) {
        this.client.setPreviewTarget(this.id, target);
    }

    public readAudio(sample: BasicSample) {
        return this.client.readAudio(this.id, getObjectId(sample));
    }

    public readSampleData(sample: BasicSample) {
        return this.client.readSampleData(this.id, getObjectId(sample));
    }

    /**
     * The sample's length in frames, which the editor's sample keeps without its data.
     */
    public getSampleLength(sample: BasicSample) {
        return sample.sampleLength;
    }

    /**
     * How the sample stores its data. The views know it, the editor's samples have no data.
     */
    public getSampleFormat(sample: BasicSample) {
        return (
            this.store.getSnapshot().views.samples.get(getObjectId(sample))
                ?.format ?? "s16le"
        );
    }

    /**
     * Whether any sample is compressed.
     */
    public hasCompressedSamples() {
        return this.document.samples.some((s) =>
            isCompressedFormat(this.getSampleFormat(s))
        );
    }

    /**
     * Whether a save with this choice has to ask about samples that few programs play in an SF3
     * file (FLAC and A-law). An explicit SF3 save compresses them as Vorbis, and SF2 files never
     * hold them.
     */
    public hasUncommonSF3Samples(format: SaveFormat) {
        return (
            format === "auto" &&
            !this.keepsUncommonSF3Samples &&
            this.getFileFormat(format) === "sf3" &&
            this.document.samples.some((s) =>
                isUncommonSF3Format(this.getSampleFormat(s))
            )
        );
    }

    /**
     * Whether a save with this choice cuts samples with more than 16 bits (24 or 32-bit integers,
     * 32 or 64-bit floats) to 16 without saying so. An explicit SF3 save compresses them instead,
     * which the user asked for, and another one asks what to do with FLAC.
     */
    public willCutBitDepth(format: SaveFormat) {
        const fileFormat = this.getFileFormat(format);
        if (fileFormat === "sfe" || format === "sf3") {
            return false;
        }
        return this.document.samples.some((s) => {
            const sampleFormat = this.getSampleFormat(s);
            return (
                isOver16BitFormat(sampleFormat) &&
                !(fileFormat === "sf3" && isUncommonSF3Format(sampleFormat))
            );
        });
    }

    /**
     * The format a save with this choice writes, "auto" meaning the last one.
     */
    public getWriteFormat(format: SaveFormat) {
        return resolveWriteFormat(
            format,
            this.document.writeFormat,
            this.document.format
        );
    }

    /**
     * The format of the file a save with this choice writes, see the function of this name.
     */
    public getFileFormat(format: SaveFormat) {
        return getFileFormat(
            this.hasCompressedSamples(),
            format,
            this.getWriteFormat(format)
        );
    }

    /**
     * Holds the bank for one save, from its first question until the file is written, and
     * returns the function that lets go of it. Returns undefined while another save holds it.
     */
    public reserveSave() {
        if (this.isSaveReserved) {
            return undefined;
        }
        this.isSaveReserved = true;
        return () => {
            this.isSaveReserved = false;
        };
    }

    /**
     * Saves the bank: asks for the file first, then has the host convert the samples for an
     * explicit SF2 or SF3 save (recorded in the history) and write the mirror, writes the file,
     * and marks the position as saved. A save waits for the one before it.
     * Throws when encoding or writing fails, including when the user cancels the file picker,
     * and an `AbortError` when the bank closes before the file is written.
     * @param uncommonSF3Samples what to do with the samples `hasUncommonSF3Samples` finds
     */
    public save(
        format: SaveFormat,
        unnamed: string,
        progressFunction?: ProgressFunction,
        uncommonSF3Samples?: UncommonSF3Choice
    ) {
        const previous = this.runningSave;
        const save = (async () => {
            await Promise.allSettled([previous]);
            await this.performSave(
                format,
                unnamed,
                progressFunction,
                uncommonSF3Samples
            );
        })();
        this.runningSave = save;
        return save;
    }

    /**
     * Releases the bank. Safe to call more than once, for example from two close prompts.
     * The host closes the mirror once a running write of it is done.
     */
    public close() {
        if (this.closeController.signal.aborted) {
            return;
        }
        this.closeController.abort();
        this.unsubscribeSync();
        this.client.closeBank(this.id);
        this.document.bank.destroySoundBank();
    }
}
