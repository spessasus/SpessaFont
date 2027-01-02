import { describe, expect, it } from "vitest";
import { AudioFiles } from "spessasynth_core";
import {
    createSamplesImportActions,
    decodeImportedAudio,
    PLAIN_IMPORT,
    prepareImportedAudio
} from "./import_sample.ts";
import { readWavRootKey } from "./wav_file.ts";
import { createRawWav } from "../test_utils/raw_wav.ts";
import {
    create24BitFLAC,
    createMonoFLAC,
    createSilentFLAC,
    createStereoFLAC
} from "../test_utils/test_flac.ts";
import { getSampleData } from "../core_backend/sample_data.ts";

/**
 * 1000 frames: silence, then a sine wave.
 */
function silenceThenSine(silent: number) {
    return Float32Array.from({ length: 1000 }, (_, i) =>
        i < silent ? 0 : Math.sin((i - silent) * 0.05)
    );
}

describe("prepareImportedAudio", () => {
    it("keeps the audio and loops the whole sample by default", () => {
        const data = silenceThenSine(100);
        const { channels, loop } = prepareImportedAudio(
            [data],
            44_100,
            undefined,
            PLAIN_IMPORT
        );
        expect(channels[0]).toBe(data);
        expect(loop).toEqual({ loopStart: 0, loopEnd: 1000 });
    });

    it("removes the silence of both channels alike", () => {
        const { channels, loop } = prepareImportedAudio(
            [silenceThenSine(100), silenceThenSine(200)],
            44_100,
            undefined,
            { removeSilence: true, trimAfterLoop: false }
        );
        expect(channels.map((c) => c.length)).toEqual([900, 900]);
        expect(loop).toEqual({ loopStart: 0, loopEnd: 900 });
    });

    it("trims after the file's loop only when there is one", () => {
        const options = { removeSilence: false, trimAfterLoop: true };
        const data = new Float32Array(1000);
        const looped = prepareImportedAudio(
            [data],
            44_100,
            { loopStart: 100, loopEnd: 500 },
            options
        );
        expect(looped.channels[0].length).toBe(508);
        const unlooped = prepareImportedAudio(
            [data],
            44_100,
            undefined,
            options
        );
        expect(unlooped.channels[0].length).toBe(1000);
    });
});

/**
 * A WAV file with a `smpl` chunk that loops frames 10 to 19.
 */
function createLoopedWav() {
    const wav = new Uint8Array(
        AudioFiles.writeWAV([new Float32Array(32)], 22_050)
    );
    const smpl = new DataView(new ArrayBuffer(8 + 60));
    for (const [i, c] of [..."smpl"].entries()) {
        smpl.setUint8(i, c.codePointAt(0) ?? 0);
    }
    smpl.setUint32(4, 60, true);
    smpl.setUint32(8 + 28, 1, true);
    smpl.setUint32(8 + 36 + 8, 10, true);
    smpl.setUint32(8 + 36 + 12, 19, true);
    const buffer = new ArrayBuffer(wav.length + smpl.byteLength);
    const file = new Uint8Array(buffer);
    file.set(wav);
    file.set(
        new Uint8Array(smpl.buffer, smpl.byteOffset, smpl.byteLength),
        wav.length
    );
    new DataView(buffer).setUint32(4, file.length - 8, true);
    return buffer;
}

/**
 * A RIFF chunk, padded to an even size unless `isPadded` is false (some writers forget).
 */
function riffChunk(tag: string, body: Uint8Array, isPadded = true) {
    const size = body.length;
    const chunk = new Uint8Array(8 + size + (isPadded ? size % 2 : 0));
    chunk.set(new TextEncoder().encode(tag), 0);
    new DataView(chunk.buffer).setUint32(4, size, true);
    chunk.set(body, 8);
    return chunk;
}

/**
 * An 8-bit mono WAV file at 22,050 Hz made of the chunks after `fmt `.
 */
function createWav(chunks: Uint8Array[]) {
    const fmt = new DataView(new ArrayBuffer(16));
    fmt.setUint16(0, 1, true);
    fmt.setUint16(2, 1, true);
    fmt.setUint32(4, 22_050, true);
    fmt.setUint32(8, 22_050, true);
    fmt.setUint16(12, 1, true);
    fmt.setUint16(14, 8, true);
    const all = [
        riffChunk(
            "fmt ",
            new Uint8Array(fmt.buffer, fmt.byteOffset, fmt.byteLength)
        ),
        ...chunks
    ];
    const total = all.reduce((sum, c) => sum + c.length, 4);
    const file = new Uint8Array(8 + total);
    file.set(new TextEncoder().encode("RIFF"), 0);
    new DataView(file.buffer).setUint32(4, total, true);
    file.set(new TextEncoder().encode("WAVE"), 8);
    let offset = 12;
    for (const chunk of all) {
        file.set(chunk, offset);
        offset += chunk.length;
    }
    return file.buffer;
}

/**
 * A `smpl` chunk body without loops, with E4 as the unity note and the pitch fraction above it.
 */
function smplBody(fraction = 0) {
    const body = new DataView(new ArrayBuffer(36));
    body.setUint32(12, 64, true);
    body.setUint32(16, fraction, true);
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
}

describe("readWavRootKey", () => {
    it("reads the unity note and the pitch fraction as the root key", () => {
        // A quarter of a semitone above E4
        const wav = createWav([
            riffChunk("data", new Uint8Array(100)),
            riffChunk("smpl", smplBody(0x40_00_00_00))
        ]);
        expect(readWavRootKey(wav)).toEqual({ key: 64, pitchCorrection: -25 });
        const plain = createWav([riffChunk("data", new Uint8Array(100))]);
        expect(readWavRootKey(plain)).toBeUndefined();
    });

    it("finds the smpl chunk after an odd sized chunk that was not padded", () => {
        const wav = createWav([
            riffChunk("data", new Uint8Array(33), false),
            riffChunk("smpl", smplBody())
        ]);
        expect(readWavRootKey(wav)?.key).toBe(64);
    });
});

/**
 * Decodes every file to a short stereo or mono buffer, and fails on files named "bad".
 */
function createStubContext() {
    return {
        decodeAudioData: (data: ArrayBuffer) => {
            const text = new TextDecoder().decode(data);
            if (text === "bad") {
                return Promise.reject(new Error("Not audio"));
            }
            const channels = text === "stereo" ? 2 : 1;
            return Promise.resolve({
                numberOfChannels: channels,
                sampleRate: 44_100,
                length: 64,
                getChannelData: () => new Float32Array(64)
            });
        }
    };
}

/**
 * A decoder that fails, for the files core reads itself.
 */
const NO_BROWSER = {
    decodeAudioData: () => Promise.reject(new Error("The browser is not used"))
};

describe("decodeImportedAudio", () => {
    it("reads a WAV file with core, at its own rate and with its loop", async () => {
        const decoded = await decodeImportedAudio(
            NO_BROWSER,
            createLoopedWav(),
            PLAIN_IMPORT
        );
        expect(decoded).toMatchObject({
            sampleRate: 22_050,
            format: "s16le",
            loop: { loopStart: 10, loopEnd: 20 },
            channelCount: 1
        });
        expect(decoded.channels[0].audio).toHaveLength(32);
    });

    it("keeps both channels and the format of a stereo file, and the loop core writes as cue points", async () => {
        const wav = AudioFiles.writeWAV(
            [new Float32Array(100), new Float32Array(100)],
            100,
            { format: "s24le", loopStart: 20, loopEnd: 80 }
        );
        const decoded = await decodeImportedAudio(
            NO_BROWSER,
            wav,
            PLAIN_IMPORT
        );
        expect(decoded).toMatchObject({
            sampleRate: 100,
            format: "s24le",
            loop: { loopStart: 20, loopEnd: 80 },
            channelCount: 2
        });
        expect(decoded.channels).toHaveLength(2);
    });

    it("lets the browser decode the files core cannot read, as new audio without a loop", async () => {
        // µ-law, which core does not read, and a file that is not a WAV file
        const files = [
            createRawWav(7, 8).buffer,
            new TextEncoder().encode("mono").buffer
        ];
        for (const file of files) {
            const decoded = await decodeImportedAudio(
                createStubContext(),
                file,
                PLAIN_IMPORT
            );
            expect(decoded).toMatchObject({
                sampleRate: 44_100,
                format: "audio",
                loop: { loopStart: 0, loopEnd: 64 },
                channelCount: 1
            });
        }
    });
});

/**
 * Decodes the stereo FLAC file with a browser that gives its audio at this rate.
 */
const decodeStereoFLAC = (sampleRate: number) =>
    decodeImportedAudio(
        {
            decodeAudioData: () =>
                Promise.resolve({
                    numberOfChannels: 2,
                    sampleRate,
                    length: 40,
                    getChannelData: () => new Float32Array(40)
                })
        },
        createStereoFLAC().buffer,
        PLAIN_IMPORT
    );

describe("FLAC import", () => {
    it("reads a mono file with core, at its own rate", async () => {
        const decoded = await decodeImportedAudio(
            NO_BROWSER,
            createMonoFLAC().buffer,
            PLAIN_IMPORT
        );
        expect(decoded).toMatchObject({
            sampleRate: 22_050,
            format: "flac",
            loop: { loopStart: 0, loopEnd: 40 },
            channelCount: 1
        });
        expect(decoded.channels[0].audio[0]).toBeCloseTo(-20_000 / 32_768, 6);
    });

    it("stores a mono file as it is", async () => {
        for (const bytes of [createMonoFLAC(), create24BitFLAC()]) {
            const { samples, failed } = await createSamplesImportActions(
                NO_BROWSER,
                [new File([bytes], "Ramp.flac")]
            );
            expect(failed).toEqual([]);
            expect(samples[0].sampleLength).toBe(40);
            expect(getSampleData(samples[0])).toEqual({
                kind: "raw",
                data: bytes,
                length: 40
            });
        }
    });

    it("leaves out the silence core adds to a damaged file", async () => {
        const bytes = createMonoFLAC();
        // The stream only has 40 of these 100 points
        bytes[25] = 100;
        const { samples, failed } = await createSamplesImportActions(
            NO_BROWSER,
            [new File([bytes], "Cut.flac")]
        );
        expect(failed).toEqual([]);
        const [sample] = samples;
        expect(sample).toMatchObject({
            sampleLength: 40,
            loopStart: 0,
            loopEnd: 40
        });
        expect(getSampleData(sample)?.data).toBeInstanceOf(Int16Array);
        expect(sample.getAudioData().at(-1)).toBeCloseTo(19_000 / 32_768, 4);
    });

    it("keeps a whole file that ends in silence", async () => {
        const bytes = createSilentFLAC();
        const { samples } = await createSamplesImportActions(NO_BROWSER, [
            new File([bytes], "Silence.flac")
        ]);
        expect(getSampleData(samples[0])).toEqual({
            kind: "raw",
            data: bytes,
            length: 40
        });
    });

    it("has the browser decode a stereo file and keeps its bit depth when the rate is the same", async () => {
        expect(await decodeStereoFLAC(22_050)).toMatchObject({
            format: "flac",
            channelCount: 2
        });
        expect(await decodeStereoFLAC(48_000)).toMatchObject({
            format: "audio"
        });
    });
});

describe("createSamplesImportActions", () => {
    it("imports every file it can decode, with root keys from the names", async () => {
        const files = [
            new File(["mono"], "Piano C4.wav"),
            new File(["stereo"], "Piano A4.wav"),
            new File(["bad"], "notes.txt")
        ];
        const { actions, samples, failed } = await createSamplesImportActions(
            createStubContext(),
            files
        );

        expect(failed).toEqual(["notes.txt"]);
        expect(actions).toHaveLength(3);
        expect(samples.map((s) => [s.name, s.originalKey])).toEqual([
            ["Piano C4", 60],
            ["Piano A4L", 69],
            ["Piano A4R", 69]
        ]);
    });
});

describe("createSamplesImportActions names", () => {
    it("reads the root key from a name that is too long for a sample", async () => {
        const { samples } = await createSamplesImportActions(
            createStubContext(),
            [new File(["mono"], `${"ż".repeat(25)} A4.wav`)]
        );
        // Two bytes each, and a sample has room for 39 with its stereo letter
        expect(samples[0].name).toBe("ż".repeat(19));
        expect(samples[0].originalKey).toBe(69);
    });

    it("gives imported samples names the bank and the import do not have yet", async () => {
        const files = [
            new File(["mono"], "Kick.wav"),
            new File(["mono"], "Kick.wav"),
            new File(["stereo"], "Pad.wav")
        ];
        const { samples } = await createSamplesImportActions(
            createStubContext(),
            files,
            { takenNames: ["Kick", "PadR"] }
        );

        expect(samples.map((s) => s.name)).toEqual([
            "Kick-1",
            "Kick-2",
            "Pad-1L",
            "Pad-1R"
        ]);
    });
});
