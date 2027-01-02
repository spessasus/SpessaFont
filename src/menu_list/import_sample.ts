import {
    AudioFiles,
    type BasicSample,
    BasicSoundBank,
    EmptySample,
    SampleTypes,
    SoundBankLoader
} from "spessasynth_core";
import { CreateSampleAction } from "./create_actions/create_sample_action.ts";
import { getRootKeyFromName } from "../utils/root_key_from_name.ts";
import { logError, logWarn } from "../utils/core_utils.ts";
import { isWavFile, readWavRootKey } from "./wav_file.ts";
import {
    encodeSampleData,
    getFLACFormat,
    getSampleFormat,
    type SampleData,
    type SampleFormat,
    setSampleData
} from "../core_backend/sample_data.ts";
import {
    clearFLACLength,
    type FLACInfo,
    readFLACInfo
} from "../utils/flac_info.ts";
import {
    type AudioDecoder,
    decodeAudioFile
} from "../utils/decode_audio_file.ts";
import {
    getSilenceCut,
    getTrimmedLength,
    type LoopPoints,
    shiftLoop
} from "../sample_editor/trim_audio.ts";
import type { SavedSettingsType } from "../settings/save_load/settings_typedef.ts";
import {
    cutText,
    getFreeName,
    MAX_STEREO_NAME_BYTES
} from "../utils/element_name.ts";

/**
 * What to do with the audio of an imported file, from the settings.
 */
export interface ImportOptions {
    removeSilence: boolean;
    trimAfterLoop: boolean;
}

export const PLAIN_IMPORT: ImportOptions = {
    removeSilence: false,
    trimAfterLoop: false
};

export function getImportOptions(settings: SavedSettingsType): ImportOptions {
    return {
        removeSilence: settings.removeImportSilence,
        trimAfterLoop: settings.trimImportAfterLoop
    };
}

/**
 * Applies the import options to decoded channels: the silence at the start goes from all
 * channels alike, and with a loop from the file, the audio after it goes.
 * @param channels the decoded channels, of one length
 * @param sampleRate their rate
 * @param fileLoop the loop the file carries, if any
 * @param options what to do
 */
export function prepareImportedAudio(
    channels: readonly Float32Array[],
    sampleRate: number,
    fileLoop: LoopPoints | undefined,
    options: ImportOptions
) {
    let result = channels;
    let length = channels[0]?.length ?? 0;
    // Without a loop in the file, the whole sample loops, like replaced audio
    let loop = fileLoop ?? { loopStart: 0, loopEnd: length };
    if (options.removeSilence) {
        const cut = getSilenceCut(
            result,
            sampleRate,
            result.map(() => loop)
        );
        if (cut !== undefined && cut > 0) {
            result = result.map((data) => data.slice(cut));
            loop = shiftLoop(loop, length, cut);
            length -= cut;
        }
    }
    if (fileLoop && options.trimAfterLoop) {
        const trimmed = getTrimmedLength(loop, length);
        if (trimmed !== undefined) {
            result = result.map((data) => data.slice(0, trimmed));
        }
    }
    return { channels: result, loop };
}

/**
 * The number of points core really decodes from a mono FLAC file. Core stops at a damaged frame or
 * the end of a cut file and fills the rest of the header's length with silence. It only counts
 * the points of a stream without a length, and only when it loads a bank, so we load one.
 */
function getDecodedFLACLength(file: Uint8Array, sampleRate: number) {
    const stream = file.slice();
    clearFLACLength(stream);
    const sample = new EmptySample();
    sample.name = "FLAC";
    sample.sampleRate = sampleRate;
    sample.setRawData(stream, 1);
    const bank = new BasicSoundBank();
    bank.addSamples([sample]);
    const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF3());
    return loaded.samples[0].sampleLength;
}

/**
 * Reads a mono FLAC file with spessasynth_core, which an SFe bank can store as it is, or gives
 * undefined when core cannot decode it or the file does not say how long it is. A damaged file gives
 * the audio before the damage, to store as PCM, as its stream no longer has the length it says.
 */
function readMonoFLAC(buffer: ArrayBuffer, { sampleRate, length }: FLACInfo) {
    const data = new Uint8Array(buffer);
    const file: SampleData = { kind: "raw", data, length };
    const format = getSampleFormat(file);
    if (
        length === 0 ||
        sampleRate === 0 ||
        (format !== "flac" && format !== "flac24")
    ) {
        return;
    }
    const sample = new EmptySample();
    setSampleData(sample, file);
    try {
        const audio = sample.getAudioData();
        const decoded = { sampleRate, format, fileLoop: undefined };
        // The missing part is silent, so only a file that ends in silence needs the slow check
        if (audio.at(-1) === 0) {
            const decodedLength = getDecodedFLACLength(data, sampleRate);
            if (decodedLength < length) {
                logWarn(
                    `The FLAC file is damaged, using ${decodedLength} of its ${length} points.`
                );
                return {
                    ...decoded,
                    channels: [audio.slice(0, decodedLength)],
                    file: undefined
                };
            }
        }
        return { ...decoded, channels: [audio], file };
    } catch (error) {
        logWarn(
            "Core cannot read the FLAC file, decoding it in the browser.",
            error
        );
        return;
    }
}

/**
 * Decodes all channels of an audio file. spessasynth_core reads a WAV file in a format it knows and
 * a mono FLAC file exactly, at its own rate and with its loop and format. The browser decodes the
 * rest without a loop, as new audio unless it is FLAC, which keeps its bit depth.
 */
async function decodeAudio(context: AudioDecoder, buffer: ArrayBuffer) {
    if (isWavFile(new DataView(buffer))) {
        try {
            const wav = AudioFiles.readWAV(buffer);
            const { loopStart, loopEnd } = wav;
            return {
                channels: wav.audioData,
                sampleRate: wav.sampleRate,
                format: wav.format,
                fileLoop:
                    loopStart === undefined || loopEnd === undefined
                        ? undefined
                        : { loopStart, loopEnd }
            };
        } catch (error) {
            // The browser may still decode formats core does not read, such as µ-law and ADPCM
            logWarn(
                "Core cannot read the WAV file, decoding it in the browser.",
                error
            );
        }
    }
    const flac = readFLACInfo(new Uint8Array(buffer));
    const mono =
        flac?.channelCount === 1 ? readMonoFLAC(buffer, flac) : undefined;
    if (mono) {
        return mono;
    }
    const audioBuffer = await decodeAudioFile(context, buffer);
    // At another rate the points are not the ones of the file
    const isExact =
        flac !== undefined &&
        flac.bitDepth <= 24 &&
        flac.sampleRate === audioBuffer.sampleRate;
    return {
        channels: Array.from({ length: audioBuffer.numberOfChannels }, (_, i) =>
            audioBuffer.getChannelData(i)
        ),
        sampleRate: audioBuffer.sampleRate,
        format: isExact ? getFLACFormat(flac.bitDepth) : ("audio" as const),
        fileLoop: undefined
    };
}

/**
 * A channel of an audio file.
 */
export interface ImportedChannel {
    readonly audio: Float32Array;
    /**
     * As a sample stores it.
     */
    readonly data: SampleData;
}

/**
 * A decoded audio file with the import options applied.
 */
export interface ImportedAudio {
    /**
     * The first two channels at most.
     */
    readonly channels: readonly ImportedChannel[];
    /**
     * How many channels the file has.
     */
    readonly channelCount: number;
    readonly sampleRate: number;
    /**
     * The format to store a mix of the channels in.
     */
    readonly format: SampleFormat;
    readonly loop: LoopPoints;
}

/**
 * Decodes an audio file, keeps the loop of a WAV file and applies the import options.
 * Each channel comes with the data to store: PCM of the file's own format for a WAV or FLAC file,
 * the file itself for mono FLAC that is whole and was not cut, and new audio for other files.
 * Throws when the file cannot be decoded.
 */
export async function decodeImportedAudio(
    context: AudioDecoder,
    buffer: ArrayBuffer,
    options: ImportOptions
): Promise<ImportedAudio> {
    const decoded = await decodeAudio(context, buffer);
    const { sampleRate, format } = decoded;
    const { channels, loop } = prepareImportedAudio(
        decoded.channels.slice(0, 2),
        sampleRate,
        decoded.fileLoop,
        options
    );
    // The import options only ever shorten the audio
    const isCut = channels[0]?.length !== decoded.channels[0]?.length;
    const file = !isCut && "file" in decoded ? decoded.file : undefined;
    return {
        channels: channels.map((audio) => ({
            audio,
            data: file ?? encodeSampleData(audio, format, sampleRate)
        })),
        loop,
        sampleRate,
        format,
        channelCount: decoded.channels.length
    };
}

/**
 * Decodes an audio file into a sample, or a stereo pair for a stereo file, named after the
 * file (with a number when the name is taken). A note in the name ("Piano C4") becomes the root
 * key, or else the unity note of a WAV file, and the loop and the bit depth of a WAV file are
 * kept. Throws when the file cannot be decoded.
 */
async function decodeSampleFile(
    context: AudioDecoder,
    file: File,
    options: ImportOptions,
    isTaken: (name: string) => boolean
) {
    const buffer = await file.arrayBuffer();
    // Read first, decoding takes the buffer
    const wavKey = readWavRootKey(buffer);
    const { channels, loop, sampleRate } = await decodeImportedAudio(
        context,
        buffer,
        options
    );
    const dotIndex = file.name.lastIndexOf(".");
    const fileName = dotIndex === -1 ? file.name : file.name.slice(0, dotIndex);
    const isStereo = channels.length > 1;
    const baseName = getFreeName(
        cutText(fileName, MAX_STEREO_NAME_BYTES),
        (name) =>
            isStereo
                ? isTaken(name + "L") || isTaken(name + "R")
                : isTaken(name)
    );
    // From the whole name, as the note often comes last
    const nameKey = getRootKeyFromName(fileName);

    const createSample = (name: string, { data }: ImportedChannel) => {
        const sample = new EmptySample();
        sample.name = name;
        sample.sampleRate = sampleRate;
        setSampleData(sample, data);
        sample.loopStart = loop.loopStart;
        sample.loopEnd = loop.loopEnd;
        if (nameKey !== undefined) {
            sample.originalKey = nameKey;
        } else if (wavKey) {
            sample.originalKey = wavKey.key;
            sample.pitchCorrection = wavKey.pitchCorrection;
        }
        return sample;
    };
    const sample = createSample(baseName + (isStereo ? "L" : ""), channels[0]);
    const samples = [sample];
    if (isStereo) {
        const right = createSample(baseName + "R", channels[1]);
        right.setLinkedSample(sample, SampleTypes.rightSample);
        samples.push(right);
    }
    return samples;
}

/**
 * How to import files, all optional.
 */
interface ImportRequest {
    options?: ImportOptions;
    /**
     * The names of the samples in the bank. New samples get other names.
     */
    takenNames?: Iterable<string>;
    /**
     * Called before each file with how many files are done.
     */
    onProgress?: (done: number, total: number) => void;
}

/**
 * Decodes several audio files into the actions that add them, for one undo step.
 * `samples` are the new samples and `failed` the names of the files that could not be decoded.
 */
export async function createSamplesImportActions(
    context: AudioDecoder,
    files: readonly File[],
    { options = PLAIN_IMPORT, takenNames = [], onProgress }: ImportRequest = {}
) {
    const samples = new Array<BasicSample>();
    const failed = new Array<string>();
    const taken = new Set(takenNames);
    for (const [i, file] of files.entries()) {
        onProgress?.(i, files.length);
        try {
            const decoded = await decodeSampleFile(
                context,
                file,
                options,
                (n) => taken.has(n)
            );
            for (const sample of decoded) {
                taken.add(sample.name);
            }
            samples.push(...decoded);
        } catch (error) {
            logError(`Failed to import ${file.name}.`, error);
            failed.push(file.name);
        }
    }
    return {
        actions: samples.map((s) => new CreateSampleAction(s)),
        samples,
        failed
    };
}
