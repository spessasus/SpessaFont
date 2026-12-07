/*
 * Reads the chunks of an imported WAV file that spessasynth_core's WAV reader leaves out.
 */

const SMPL_UNITY_NOTE = 12;
const SMPL_PITCH_FRACTION = 16;
const SMPL_LOOP_COUNT = 28;

function readTag(view: DataView, offset: number) {
    return String.fromCodePoint(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
    );
}

/**
 * Whether the four bytes could be a chunk tag (printable ASCII).
 */
function isTag(view: DataView, offset: number) {
    if (offset + 4 > view.byteLength) {
        return false;
    }
    for (let i = 0; i < 4; i++) {
        const byte = view.getUint8(offset + i);
        if (byte < 0x20 || byte > 0x7e) {
            return false;
        }
    }
    return true;
}

export function isWavFile(view: DataView) {
    return (
        view.byteLength >= 12 &&
        readTag(view, 0) === "RIFF" &&
        readTag(view, 8) === "WAVE"
    );
}

/**
 * Calls `onChunk` with each chunk of a WAV file (its tag, and where its body starts and its
 * size). Nothing is called for a file that is not a WAV file.
 */
function forEachWavChunk(
    view: DataView,
    onChunk: (tag: string, body: number, size: number) => void
) {
    if (!isWavFile(view)) {
        return;
    }
    for (let offset = 12; offset + 8 <= view.byteLength;) {
        const tag = readTag(view, offset);
        const size = view.getUint32(offset + 4, true);
        const body = offset + 8;
        if (body + size > view.byteLength) {
            break;
        }
        onChunk(tag, body, size);
        // Chunks are padded to an even size with a zero byte. Some writers leave it out, then
        // the next tag starts where the pad byte would be
        const end = body + size;
        offset = size % 2 === 1 && !isTag(view, end) ? end + 1 : end;
    }
}

/**
 * The key a WAV file says its audio plays at, from its `smpl` chunk: the MIDI unity note, and
 * the pitch fraction above it as the cents to correct. Undefined without a `smpl` chunk.
 */
export function readWavRootKey(file: ArrayBuffer) {
    const view = new DataView(file);
    let rootKey: { key: number; pitchCorrection: number } | undefined;
    forEachWavChunk(view, (tag, body, size) => {
        if (rootKey || tag !== "smpl" || size < SMPL_LOOP_COUNT) {
            return;
        }
        const note = view.getUint32(body + SMPL_UNITY_NOTE, true);
        // The fraction of a semitone the audio is above the note, 0x80000000 is 50 cents
        const fraction = view.getUint32(body + SMPL_PITCH_FRACTION, true);
        const cents = Math.round((fraction / 2 ** 32) * 100);
        // More than half a semitone sharp is closer to the next note, tuned down
        const key = cents > 50 ? note + 1 : note;
        if (key <= 127) {
            rootKey = {
                key,
                pitchCorrection: cents > 50 ? 100 - cents : -cents
            };
        }
    });
    return rootKey;
}
