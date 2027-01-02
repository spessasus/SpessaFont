import { downloadBlob } from "../utils/download_blob.ts";
import type { BankFormat } from "./bank_format.ts";

/**
 * "auto" saves in the format the bank was last written in (or loaded from), see
 * `resolveWriteFormat`.
 */
export type SaveFormat = "auto" | "sf2" | "dls" | "sf3" | "sfe";

export type WriteFormat = Exclude<SaveFormat, "auto">;

/**
 * The file extension of each format, without the dot.
 */
export const FILE_EXTENSIONS: Readonly<Record<WriteFormat, string>> = {
    sf2: "sf2",
    dls: "dls",
    sf3: "sf3",
    sfe: "sf4"
};

/**
 * What a save does with the samples few programs play in an SF3 file (see `isUncommonSF3Format`).
 */
export type UncommonSF3Choice = "keep" | "convert";

/**
 * Why the host could not write a bank, when the reason is one the user can act on: the Vorbis
 * encoder did not load (offline before it was cached).
 */
export type WriteFailure = "encoderUnavailable";

/**
 * A save the host could not write.
 */
export class SaveError extends Error {
    public readonly failure: WriteFailure | undefined;

    public constructor(message: string, failure: WriteFailure | undefined) {
        super(message);
        this.name = "SaveError";
        this.failure = failure;
    }
}

/**
 * Browsers fail to create a single Blob part larger than this.
 */
const MAX_BLOB_PART = 2_147_483_648;
const BLOB_CHUNK_SIZE = 52_428_800;

/**
 * The format a save writes. "auto" means SFe in SFe mode, and otherwise the last one, except
 * that SF2 mode does not write SFe.
 */
export function resolveWriteFormat(
    format: SaveFormat,
    lastWriteFormat: WriteFormat,
    bankFormat: BankFormat
) {
    if (format !== "auto") {
        return format;
    }
    if (bankFormat === "sfe") {
        return "sfe";
    }
    return lastWriteFormat === "sfe" ? "sf2" : lastWriteFormat;
}

/**
 * The format of the file a save writes. An explicit SF2 or SF3 save
 * writes its own (the host decodes or compresses the samples first). On "auto" the samples
 * decide: SF3 when any is compressed (a loaded SF3, samples pasted from one, or an earlier SF3
 * save), and SF2 otherwise. FLAC and A-law only count when the last file was an SF3 one, which can
 * hold nothing else. In another bank they are imports, which an SF2 file stores as 16-bit.
 */
export function getFileFormat(
    hasCompressedSamples: boolean,
    hasUncommonSF3Samples: boolean,
    format: SaveFormat,
    target: WriteFormat
): WriteFormat {
    if (target !== "sf2" && target !== "sf3") {
        return target;
    }
    if (format !== "auto") {
        return format === "sf3" ? "sf3" : "sf2";
    }
    return hasCompressedSamples || (target === "sf3" && hasUncommonSF3Samples)
        ? "sf3"
        : "sf2";
}

function createBlob(binary: ArrayBuffer) {
    if (binary.byteLength <= MAX_BLOB_PART) {
        return new Blob([binary]);
    }
    const chunks = new Array<ArrayBuffer>();
    for (let start = 0; start < binary.byteLength; start += BLOB_CHUNK_SIZE) {
        chunks.push(binary.slice(start, start + BLOB_CHUNK_SIZE));
    }
    return new Blob(chunks);
}

/**
 * The part of a `FileSystemFileHandle` a save uses.
 */
export interface SaveFileHandle {
    readonly name: string;
    createWritable(): Promise<{
        write(data: ArrayBuffer): Promise<void>;
        close(): Promise<void>;
    }>;
}

/**
 * Asks where to save before anything is converted or encoded, so a cancelled picker changes
 * nothing. Returns the handle to write to, or undefined when the browser can only download.
 * Throws an `AbortError` when the user cancels the file picker.
 * @param name the suggested file name
 * @param handle the handle from the previous save, if any
 * @param shouldPickNewFile show the file picker even if a handle exists ("save as")
 */
export async function pickSaveFile(
    name: string,
    handle: SaveFileHandle | undefined,
    shouldPickNewFile: boolean
) {
    if (!("showSaveFilePicker" in globalThis)) {
        return undefined;
    }
    if (handle && !shouldPickNewFile) {
        return handle;
    }
    return showSaveFilePicker({
        id: "spessafont-save-file",
        suggestedName: name
    });
}

/**
 * Writes the file to the picked handle, or downloads it when there is none.
 * Returns the handle to reuse for the next save.
 */
export async function writeFile(
    binary: ArrayBuffer,
    name: string,
    handle: SaveFileHandle | undefined
) {
    if (handle) {
        const writable = await handle.createWritable();
        await writable.write(binary);
        await writable.close();
        return handle;
    }
    downloadBlob(createBlob(binary), name);
    return undefined;
}
