import type { BasicSample } from "spessasynth_core";
import type { HistoryAction } from "../core_backend/history.ts";
import type { BankDocument } from "../core_backend/bank_document.ts";
import type { ChangeSet } from "../core_backend/change_set.ts";
import type { SampleDataSource } from "../core_backend/sample_data_source.ts";
import {
    encodeSampleData,
    type SampleData,
    type SampleFormat,
    setSampleData
} from "../core_backend/sample_data.ts";

export interface SampleAudio {
    /**
     * As the sample stores it, so undo restores a compressed stream without encoding it again.
     */
    data: SampleData;
    sampleRate: number;
    loopStart: number;
    loopEnd: number;
}

export interface NewSampleAudio {
    data: Float32Array;
    sampleRate: number;
    /**
     * The new loop points, by default the whole new audio.
     */
    loopStart?: number;
    loopEnd?: number;
    /**
     * How to store the audio, by default as the sample stores it now (see `encodeSampleData`).
     */
    format?: SampleFormat;
}

/**
 * Replaces the audio of a sample (a new file, or normalized audio) and its loop points.
 * The editor's sample holds the data only until the mirror took it.
 */
export class ReplaceSampleAudioAction implements HistoryAction {
    /**
     * Reads the current audio for the undo first.
     */
    public static async create(
        source: SampleDataSource,
        sample: BasicSample,
        audio: NewSampleAudio
    ) {
        const format = audio.format ?? source.getSampleFormat(sample);
        const before = await source.readSampleData(sample);
        return new ReplaceSampleAudioAction(sample, before, {
            data: encodeSampleData(audio.data, format, audio.sampleRate),
            sampleRate: audio.sampleRate,
            loopStart: audio.loopStart ?? 0,
            loopEnd: audio.loopEnd ?? audio.data.length
        });
    }

    private readonly sample: BasicSample;
    private readonly before: SampleAudio;
    private readonly after: SampleAudio;

    public readonly label = "changeAudio";

    /**
     * @param sample the sample
     * @param before its data now, for the undo
     * @param after the new audio as the sample will store it
     */
    public constructor(
        sample: BasicSample,
        before: SampleData,
        after: SampleAudio
    ) {
        this.sample = sample;
        this.before = {
            data: before,
            sampleRate: sample.sampleRate,
            loopStart: sample.loopStart,
            loopEnd: sample.loopEnd
        };
        this.after = after;
    }

    private apply(changes: ChangeSet, audio: SampleAudio) {
        // The rate first, as new audio keeps the sample's rate
        this.sample.sampleRate = audio.sampleRate;
        setSampleData(this.sample, audio.data);
        this.sample.loopStart = audio.loopStart;
        this.sample.loopEnd = audio.loopEnd;
        changes.touchSampleAudio(this.sample);
    }

    public do(_document: BankDocument, changes: ChangeSet) {
        this.apply(changes, this.after);
    }

    public undo(_document: BankDocument, changes: ChangeSet) {
        this.apply(changes, this.before);
    }
}
