/**
 * What the STREAMINFO block at the start of a FLAC file says: 20 bits for the rate at byte 18, then
 * 3 for the channels, 5 for the bit depth and 36 for the length.
 */
export interface FLACInfo {
    sampleRate: number;
    channelCount: number;
    bitDepth: number;
    /**
     * In sample points, 0 when the file does not say it.
     */
    length: number;
}

const STREAMINFO_START = 18;
const STREAMINFO_END = 42;

/**
 * Reads the format of a FLAC file, or gives undefined for another file.
 */
export function readFLACInfo(bytes: Uint8Array): FLACInfo | undefined {
    if (
        bytes.length < STREAMINFO_END ||
        String.fromCodePoint(...bytes.subarray(0, 4)) !== "fLaC"
    ) {
        return undefined;
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const format = view.getUint32(STREAMINFO_START);
    return {
        sampleRate: format >>> 12,
        channelCount: ((format >> 9) & 0x07) + 1,
        bitDepth: ((format >> 4) & 0x1f) + 1,
        length: (format & 0x0f) * 2 ** 32 + view.getUint32(STREAMINFO_START + 4)
    };
}

/**
 * Sets the length of a FLAC file to 0, which means unknown.
 */
export function clearFLACLength(bytes: Uint8Array) {
    // The bit depth is in the upper half of the first byte
    bytes[STREAMINFO_START + 3] &= 0xf0;
    bytes.fill(0, STREAMINFO_START + 4, STREAMINFO_START + 8);
}
