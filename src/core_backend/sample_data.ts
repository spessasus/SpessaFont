import {
    type AudioFileFormat,
    AudioFiles,
    type BasicSample,
    type SampleRawData,
    type WaveFormat,
    type WaveWriteFormat
} from "spessasynth_core";
import { readFLACInfo } from "../utils/flac_info.ts";

/**
 * A sample's data as the editor and the host pass it around: the data as a file stores it
 * (16-bit points, or a whole WAV or Ogg file) with the sample's length, which for points is
 * their count, or new audio, which core keeps as 32-bit floats.
 */
export type SampleData =
    | {
          readonly kind: "raw";
          readonly data: SampleRawData;
          readonly length: number;
      }
    | { readonly kind: "audio"; readonly data: Float32Array };

/**
 * How a sample stores its audio, as core's `AudioFiles.getFormat` tells it: the PCM formats are
 * 16-bit points or a mono WAV file that core plays (A-law too). "flac" is a FLAC stream of up to 16
 * bits and "flac24" one of 24, which core does not tell apart. "vorbis" is an Ogg Vorbis
 * stream, and "other" is data core cannot play (ADPCM, a stereo WAV file, a broken file),
 * which plays as silence. "audio" is new audio (an edited Vorbis sample, an imported MP3) with no
 * format of its own: SFe files store it as 32-bit floats, the other formats as 16-bit.
 */
export type SampleFormat = AudioFileFormat | "flac24" | "audio";

const RESOLUTION: Record<WaveWriteFormat, number> = {
    u8: 1,
    s16le: 2,
    s24le: 3,
    f32le: 4
};

/**
 * The sample's data without copying it, or undefined when it has none. It is the sample's own
 * array, which its clones share and whose headers core reads only once, so nothing may change it
 * in place.
 */
export function getSampleData(sample: BasicSample): SampleData | undefined {
    const raw = sample.getRawData();
    if (raw) {
        return { kind: "raw", data: raw, length: sample.sampleLength };
    }
    return sample.hasData
        ? { kind: "audio", data: sample.getAudioData() }
        : undefined;
}

/**
 * Gives the sample the data. Its sample rate stays, also for new audio.
 */
export function setSampleData(sample: BasicSample, data: SampleData) {
    if (data.kind === "audio") {
        sample.setAudioData(data.data, sample.sampleRate);
    } else if (data.data instanceof Int16Array) {
        // Core makes the sample as long as its points
        sample.setRawData(data.data);
    } else {
        sample.setRawData(data.data, data.length);
    }
}

/**
 * The data of a sample that has none, such as a new empty one.
 */
export function createEmptySampleData(): SampleData {
    return { kind: "raw", data: new Int16Array(0), length: 0 };
}

/**
 * A copy, so two samples never share an array that one of them changes.
 */
export function copySampleData(data: SampleData): SampleData {
    return data.kind === "raw"
        ? { kind: "raw", data: data.data.slice(), length: data.length }
        : { kind: "audio", data: data.data.slice() };
}

/**
 * The same data when its array is its own, which is safe to share as nothing changes sample
 * data in place (an edit or a conversion gives the sample new arrays). Data loaded from a file
 * is a view into all of it, and sharing that would keep the whole file alive after its bank
 * closes, so only the sample's own bytes are copied then.
 */
export function shareOwnSampleData(data: SampleData) {
    const array = data.data;
    return array.byteOffset === 0 &&
        array.byteLength === array.buffer.byteLength
        ? data
        : copySampleData(data);
}

/**
 * Whether both are the very same arrays, which tells whether something gave a sample new data.
 */
export function isSameSampleData(
    a: SampleData | undefined,
    b: SampleData | undefined
) {
    return a === undefined || b === undefined
        ? a === b
        : a.data === b.data &&
              (a.kind !== "raw" || b.kind !== "raw" || a.length === b.length);
}

/**
 * Gives a sample without data the length of the data the host keeps for it, as the editor's
 * samples never hold data for long.
 */
export function setLengthWithoutData(sample: BasicSample, length: number) {
    // Only a file takes a length of its own, and the length stays when the data goes
    sample.setRawData(new Uint8Array(0), length);
    sample.releaseData();
}

/**
 * How the data stores its audio, read from its headers the way core tells what it can play.
 */
export function getSampleFormat(data: SampleData): SampleFormat {
    if (data.kind === "audio") {
        return "audio";
    }
    const format = AudioFiles.getFormat(data.data);
    return format === "flac" && !(data.data instanceof Int16Array)
        ? getFLACFormat(readFLACInfo(data.data)?.bitDepth)
        : format;
}

/**
 * The format of a FLAC stream with this bit depth.
 */
export function getFLACFormat(bitDepth = 16): "flac" | "flac24" {
    return bitDepth > 16 ? "flac24" : "flac";
}

/**
 * Whether samples of this format count as compressed: Vorbis, and data core cannot play. An SF2
 * file stores them as 16-bit audio or as silence, so an "auto" save writes SF3 for them. Core's
 * `AudioFiles.isCompressed` counts A-law and FLAC too, but an SF2 file keeps all of their points up to
 * 16 bits, so they count as PCM here.
 */
export function isCompressedFormat(
    format: SampleFormat | undefined
): format is "vorbis" | "other" {
    return format === "vorbis" || format === "other";
}

/**
 * The closest format core writes, as it writes the formats it only reads: A-law as 16-bit, and
 * 32-bit integers and 64-bit floats as 32-bit floats. It has no FLAC encoder, so FLAC becomes PCM of
 * the same bit depth.
 */
function getWrittenFormat(format: WaveFormat | "flac" | "flac24") {
    switch (format) {
        case "alaw":
        case "flac": {
            return "s16le";
        }

        case "flac24": {
            return "s24le";
        }

        case "s32le":
        case "f64le": {
            return "f32le";
        }

        default: {
            return format;
        }
    }
}

/**
 * Whether an edit of a sample in this format loses what goes past full scale. Whole numbers have
 * no room above it, floats and new audio keep it.
 */
export function isClippedFormat(format: SampleFormat) {
    return (
        format !== "audio" &&
        !isCompressedFormat(format) &&
        getWrittenFormat(format) !== "f32le"
    );
}

/**
 * Whether samples of this format hold more than 16 bits, which SF2 and DLS files cannot store.
 * New audio does not count, it has no format of its own (core's `getSF2Losses` agrees).
 */
export function isOver16BitFormat(format: SampleFormat) {
    return (
        format !== "audio" &&
        !isCompressedFormat(format) &&
        RESOLUTION[getWrittenFormat(format)] > RESOLUTION.s16le
    );
}

/**
 * Whether an SF3 file keeps samples of this format as they are, though only Ogg Vorbis is official
 * there. SpessaSynth and FluidSynth 2.6 play them, other programs may not.
 */
export function isUncommonSF3Format(format: SampleFormat) {
    return format === "alaw" || format === "flac" || format === "flac24";
}

/**
 * Stores audio in a format: 16-bit points, or a mono WAV file for the other PCM formats. A format
 * core only reads becomes the closest one it writes (A-law and FLAC). The rest becomes new
 * audio, as an edited Vorbis stream is not encoded again.
 * @param audio the audio, which new audio keeps as its array
 * @param format the format to store it in
 * @param sampleRate the rate a WAV file's header says, which core ignores when playing
 */
export function encodeSampleData(
    audio: Float32Array,
    format: SampleFormat,
    sampleRate: number
): SampleData {
    if (format === "audio" || isCompressedFormat(format)) {
        return { kind: "audio", data: audio };
    }
    const written = getWrittenFormat(format);
    if (written === "s16le") {
        const points = new Int16Array(audio.length);
        for (let i = 0; i < audio.length; i++) {
            // Rounded and limited like core's WAV writer does it
            points[i] = Math.max(
                -32_768,
                Math.min(32_767, Math.floor(audio[i] * 32_768 + 0.5))
            );
        }
        return { kind: "raw", data: points, length: audio.length };
    }
    const wav = AudioFiles.writeWAV([audio], sampleRate, {
        format: written,
        normalizeAudio: false
    });
    return { kind: "raw", data: new Uint8Array(wav), length: audio.length };
}

/**
 * The WAV format that keeps what the samples hold: their own PCM format (or the closest one
 * core writes), 32-bit floats for new audio, and 16-bit for Vorbis and data core cannot play.
 * Several samples get the widest one.
 */
export function getWavExportFormat(formats: readonly SampleFormat[]) {
    let result: WaveWriteFormat = "u8";
    for (const format of formats) {
        let pcm: WaveWriteFormat;
        if (format === "audio") {
            pcm = "f32le";
        } else if (isCompressedFormat(format)) {
            pcm = "s16le";
        } else {
            pcm = getWrittenFormat(format);
        }
        if (RESOLUTION[pcm] > RESOLUTION[result]) {
            result = pcm;
        }
    }
    return result;
}
