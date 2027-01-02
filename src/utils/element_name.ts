/**
 * The longest name the editors let an element have, in UTF-8 bytes. An SFe file has room for no
 * more (SFe 4.0, section 5.6). SF2 mode has the same limit, though SF2 files have room for more
 * accented letters (one byte each in Latin-1). A name then stays whole when the bank is saved as
 * SFe later.
 */
export const MAX_NAME_BYTES = 40;
/**
 * The same for a stereo sample without its "L" or "R".
 */
export const MAX_STEREO_NAME_BYTES = MAX_NAME_BYTES - 1;

export function getUTF8Size(text: string) {
    return new TextEncoder().encode(text).length;
}

/**
 * The start of the text that fits in this many UTF-8 bytes, without half a character at the end.
 */
export function cutText(text: string, maxBytes: number) {
    const { read } = new TextEncoder().encodeInto(
        text,
        new Uint8Array(maxBytes)
    );
    return text.slice(0, read);
}

/**
 * The name itself when it is free, or else the name with the first free number (`Name-1`),
 * like core's cloner names copies. Two elements with one name look the same in the lists, and
 * other editors tell children apart by name.
 * @param name the wanted name
 * @param isTaken whether a candidate is already used
 */
export function getFreeName(
    name: string,
    isTaken: (candidate: string) => boolean
) {
    if (!isTaken(name)) {
        return name;
    }
    for (let count = 1; ; count++) {
        const suffix = `-${count}`;
        // With room for the "L" or "R" a stereo sample may get
        const numbered =
            cutText(name, MAX_STEREO_NAME_BYTES - suffix.length) + suffix;
        if (!isTaken(numbered)) {
            return numbered;
        }
    }
}
