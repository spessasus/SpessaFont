import type { BasicSoundBank, SoundBankInfoData } from "spessasynth_core";

const LATIN_1_MAX = 0xff;
const ASCII_MAX = 0x7f;
/**
 * The most bytes core's SF2 writer gives an INFO text, without its closing zero.
 */
const SF2_TEXT_BYTES = 255;
const SF2_COMMENT_BYTES = 65_535;
/**
 * The sound engine an SFe bank has, which an SF2 file does not claim (see core's writer).
 */
const SFE_ENGINE = "SFe 4";

export function isOutsideLatin1(text: string | undefined) {
    if (text === undefined) {
        return false;
    }
    for (const char of text) {
        const code = char.codePointAt(0);
        if (code !== undefined && code > LATIN_1_MAX) {
            return true;
        }
    }
    return false;
}

/**
 * Whether a name uses characters outside Latin-1 (Polish letters, CJK). spessasynth_core
 * writes names as one byte per character, so these come back wrong in SF2, SF3, SFe and DLS
 * files (CORE_WISHLIST.md, item 3). Bank info texts are UTF-8 where needed, so they are fine.
 */
export function hasNameOutsideLatin1(bank: BasicSoundBank, isSFe: boolean) {
    const names = [
        ...bank.presets.map((p) => p.name),
        ...bank.instruments.map((i) => i.name),
        ...bank.samples.map((s) => s.name),
        // The other formats have no custom curves
        ...(isSFe ? bank.customCurves.map((c) => c.name) : [])
    ];
    return names.some((text) => isOutsideLatin1(text));
}

/**
 * The size core's SF2 writer gives a text: Latin-1 with a byte per character when the bytes
 * read back as the same text, and UTF-8 otherwise. Its reader tries UTF-8 first, so Latin-1
 * bytes that happen to form UTF-8 are written as UTF-8.
 */
function getSF2TextSize(text: string) {
    const codes = Array.from(text, (char) => char.codePointAt(0) ?? 0);
    if (codes.every((code) => code <= ASCII_MAX)) {
        return text.length;
    }
    if (codes.every((code) => code <= LATIN_1_MAX)) {
        try {
            new TextDecoder("utf-8", { fatal: true }).decode(
                Uint8Array.from(codes)
            );
        } catch {
            // Not UTF-8, so the reader falls back to Latin-1 and gets the same text
            return text.length;
        }
    }
    return new TextEncoder().encode(text).length;
}

/**
 * Whether an SF2 or SF3 save cuts one of the bank info texts. They hold 255 bytes, the comment
 * (with the subject added to it) 65,535, and letters outside Latin-1 take two to four bytes.
 * Core's `getSF2Losses` does not count cut texts (CORE_WISHLIST.md, item 25), so its writer's
 * rule is copied here.
 */
export function hasCutInfoText(info: Readonly<SoundBankInfoData>) {
    const { soundEngine, subject, comment } = info;
    const texts = [
        info.name,
        soundEngine === SFE_ENGINE ? undefined : soundEngine,
        info.romInfo,
        info.engineer,
        info.product,
        info.copyright
    ];
    // Core writes the subject at the end of the comment, as SF2 has no subject chunk
    const commentText = subject
        ? (comment ? comment + "\n" : "") + subject
        : comment;
    return (
        texts.some(
            (text) =>
                text !== undefined && getSF2TextSize(text) > SF2_TEXT_BYTES
        ) ||
        (commentText !== undefined &&
            getSF2TextSize(commentText) > SF2_COMMENT_BYTES)
    );
}
