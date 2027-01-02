import { create24BitFLAC, createMonoFLAC } from "../test_utils/test_flac.ts";
import { describe, expect, it } from "vitest";
import {
    AudioFiles,
    BasicSoundBank,
    EmptySample,
    type WaveWriteFormat
} from "spessasynth_core";
import { encodeVorbis } from "../test_utils/test_vorbis.ts";
import { createRawWav } from "../test_utils/raw_wav.ts";
import {
    encodeSampleData,
    getSampleData,
    getSampleFormat,
    getWavExportFormat,
    isClippedFormat,
    isCompressedFormat,
    isOver16BitFormat,
    isSameSampleData,
    type SampleData,
    setSampleData,
    shareOwnSampleData
} from "./sample_data.ts";

// A Vorbis stream decoded before core's decoder is ready stays silent
await BasicSoundBank.ready;

function raw(data: Int16Array | Uint8Array): SampleData {
    return { kind: "raw", data, length: 4 };
}

function wav(format: WaveWriteFormat, channels = 1) {
    const audio = Array.from(
        { length: channels },
        () => new Float32Array([0.5, -0.5, 0.25, -0.25])
    );
    return new Uint8Array(AudioFiles.writeWAV(audio, 44_100, { format }));
}

/**
 * Decodes the data the way core plays it, which throws for data it cannot decode.
 */
function decodeInCore(data: Uint8Array) {
    const sample = new EmptySample();
    sample.setRawData(data, 4);
    return sample.getAudioData();
}

describe("getSampleFormat", () => {
    it("tells the formats core plays", async () => {
        expect(
            getSampleFormat({ kind: "audio", data: new Float32Array(4) })
        ).toBe("audio");
        const points = raw(new Int16Array(4));
        expect(getSampleFormat(points)).toBe("s16le");
        const vorbis = await encodeVorbis();
        expect(getSampleFormat(raw(vorbis))).toBe("vorbis");
        expect(decodeInCore(vorbis)).toHaveLength(4);
        for (const format of ["u8", "s16le", "s24le", "f32le"] as const) {
            const data = wav(format);
            expect(getSampleFormat(raw(data))).toBe(format);
            expect(decodeInCore(data)).toHaveLength(4);
        }
        // Formats core reads but does not write
        const readOnly = {
            s32le: createRawWav(1, 32),
            f64le: createRawWav(3, 64),
            alaw: createRawWav(6, 8)
        };
        for (const [format, data] of Object.entries(readOnly)) {
            expect(getSampleFormat(raw(data))).toBe(format);
            expect(decodeInCore(data)).toHaveLength(4);
        }
    });

    it("calls data core cannot decode other", async () => {
        // A stereo Vorbis stream
        const stereoVorbis = await encodeVorbis();
        stereoVorbis[27 + stereoVorbis[26] + 11] = 2;
        const unplayable = [
            // A stereo file, and a format core does not read (µ-law)
            wav("s16le", 2),
            createRawWav(7, 8),
            new Uint8Array(64).fill(7),
            new Uint8Array([0x4f, 0x67]),
            stereoVorbis
        ];
        for (const data of unplayable) {
            expect(getSampleFormat(raw(data))).toBe("other");
            expect(() => decodeInCore(data)).toThrow();
        }
    });
});

describe("FLAC", () => {
    it("tells 24-bit streams from the ones that fit in 16 bits", () => {
        const mono = createMonoFLAC();
        const fine = create24BitFLAC();
        expect(getSampleFormat(raw(mono))).toBe("flac");
        expect(getSampleFormat(raw(fine))).toBe("flac24");
        expect(decodeInCore(mono)).toHaveLength(4);
        expect(decodeInCore(fine)).toHaveLength(4);
    });

    it("counts as PCM of its bit depth", () => {
        for (const format of ["flac", "flac24"] as const) {
            expect(isCompressedFormat(format)).toBe(false);
            expect(isClippedFormat(format)).toBe(true);
        }
        expect(isOver16BitFormat("flac")).toBe(false);
        expect(isOver16BitFormat("flac24")).toBe(true);
    });

    it("becomes PCM when it is edited or exported", () => {
        const audio = new Float32Array([0, 0.5]);
        expect(getSampleFormat(encodeSampleData(audio, "flac", 44_100))).toBe(
            "s16le"
        );
        expect(getSampleFormat(encodeSampleData(audio, "flac24", 44_100))).toBe(
            "s24le"
        );
        expect(getWavExportFormat(["flac"])).toBe("s16le");
        expect(getWavExportFormat(["flac", "flac24"])).toBe("s24le");
    });
});

describe("format rules", () => {
    it("count A-law as PCM that fits in 16 bits", () => {
        expect(isCompressedFormat("alaw")).toBe(false);
        expect(isOver16BitFormat("alaw")).toBe(false);
        expect(isClippedFormat("alaw")).toBe(true);
    });

    it("count 32-bit integers and 64-bit floats as more than 16 bits, whose edits keep their peaks", () => {
        for (const format of ["s32le", "f64le"] as const) {
            expect(isOver16BitFormat(format)).toBe(true);
            expect(isClippedFormat(format)).toBe(false);
        }
    });
});

describe("encodeSampleData", () => {
    const audio = new Float32Array([0, 0.5, -1, 1.5]);

    it("stores 16-bit points rounded and limited, like core's WAV writer", () => {
        const data = encodeSampleData(audio, "s16le", 44_100);
        expect(data).toEqual(raw(new Int16Array([0, 16_384, -32_768, 32_767])));
        // Core writes no A-law, and its points fit in 16 bits
        expect(encodeSampleData(audio, "alaw", 44_100)).toEqual(data);
    });

    it("stores the other PCM formats as a mono WAV file that keeps the format", () => {
        for (const format of ["u8", "s24le", "f32le"] as const) {
            const data = encodeSampleData(audio, format, 22_050);
            expect(getSampleFormat(data)).toBe(format);
            const sample = new EmptySample();
            sample.sampleRate = 22_050;
            setSampleData(sample, data);
            expect(sample.sampleLength).toBe(4);
            expect(sample.getAudioData()[1]).toBeCloseTo(0.5, 2);
        }
    });

    it("stores 32-bit integers and 64-bit floats as 32-bit floats, as core writes them", () => {
        for (const format of ["s32le", "f64le"] as const) {
            const data = encodeSampleData(audio, format, 22_050);
            expect(getSampleFormat(data)).toBe("f32le");
        }
    });

    it("keeps the audio of the other formats as new audio", () => {
        for (const format of ["audio", "vorbis", "other"] as const) {
            expect(encodeSampleData(audio, format, 44_100)).toEqual({
                kind: "audio",
                data: audio
            });
        }
    });
});

describe("getWavExportFormat", () => {
    it("picks the widest format of the samples", () => {
        expect(getWavExportFormat(["s16le"])).toBe("s16le");
        expect(getWavExportFormat(["u8"])).toBe("u8");
        expect(getWavExportFormat(["u8", "s24le"])).toBe("s24le");
        expect(getWavExportFormat(["s24le", "audio"])).toBe("f32le");
        expect(getWavExportFormat(["vorbis", "u8"])).toBe("s16le");
        expect(getWavExportFormat(["other"])).toBe("s16le");
        // The closest formats core writes
        expect(getWavExportFormat(["alaw"])).toBe("s16le");
        expect(getWavExportFormat(["u8", "s32le"])).toBe("f32le");
        expect(getWavExportFormat(["f64le"])).toBe("f32le");
    });
});

describe("sample data helpers", () => {
    it("reads and gives a sample its data", () => {
        const sample = new EmptySample();
        expect(getSampleData(sample)).toBeUndefined();
        const points = raw(new Int16Array([1, 2, 3, 4]));
        setSampleData(sample, points);
        expect(isSameSampleData(getSampleData(sample), points)).toBe(true);
        sample.releaseData();
        expect(getSampleData(sample)).toBeUndefined();
        expect(sample.sampleLength).toBe(4);

        const audio = new Float32Array([0.25]);
        setSampleData(sample, { kind: "audio", data: audio });
        expect(getSampleData(sample)).toEqual({ kind: "audio", data: audio });
    });

    it("shares data that owns its buffer and copies a view into a file", () => {
        const own = raw(new Int16Array(4));
        expect(shareOwnSampleData(own)).toBe(own);
        const file = new Int16Array(16);
        const view = raw(file.subarray(4, 8));
        const shared = shareOwnSampleData(view);
        expect(shared).toEqual(view);
        expect(shared.data.buffer).not.toBe(file.buffer);
    });
});
