import type { BasicSample } from "spessasynth_core";
import type { SampleData, SampleFormat } from "./sample_data.ts";

/**
 * Where the editor reads sample audio from. The mirror holds it, and once it runs on the
 * synthesizer's thread the reads are messages, so they are async already.
 */
export interface SampleDataSource {
    /**
     * The decoded audio.
     */
    readAudio(sample: BasicSample): Promise<Float32Array>;

    /**
     * The data as the sample stores it, which an undo can restore without encoding it again.
     */
    readSampleData(sample: BasicSample): Promise<SampleData>;

    /**
     * How the sample stores its data, which an edit keeps.
     */
    getSampleFormat(sample: BasicSample): SampleFormat;
}
