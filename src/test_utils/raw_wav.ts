/**
 * A mono WAV file in a format core's WAV writer cannot make, such as A-law or 32-bit integers.
 * Its points are all zero bytes.
 * @param tag the format tag: 1 for whole numbers, 3 for floats, 6 for A-law, 7 for µ-law
 * @param bits the bits per point
 * @param length the number of points
 */
export function createRawWav(tag: number, bits: number, length = 4) {
    const dataSize = (bits / 8) * length;
    const file = new Uint8Array(44 + dataSize);
    const view = new DataView(file.buffer);
    const text = (offset: number, value: string) => {
        for (const [i, char] of [...value].entries()) {
            file[offset + i] = char.codePointAt(0) ?? 0;
        }
    };
    text(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    text(8, "WAVE");
    text(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, tag, true);
    // Mono at 8 kHz
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, (8000 * bits) / 8, true);
    view.setUint16(32, bits / 8, true);
    view.setUint16(34, bits, true);
    text(36, "data");
    view.setUint32(40, dataSize, true);
    return file;
}
