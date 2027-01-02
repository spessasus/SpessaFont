/*
 * Short FLAC files for tests, made with the reference encoder. Each is a ramp of 40 points, and
 * the right channel of the stereo one goes down by 500 a point.
 */

const decode = (base64: string) =>
    Uint8Array.from(atob(base64), (c) => c.codePointAt(0) ?? 0);

/**
 * Mono, 16-bit at 22050 Hz, each point 1000 more than the last, from -20000.
 */
export const createMonoFLAC = () =>
    decode(
        "ZkxhQ4AAACIQABAAAAAUAAAUBWIg8AAAACj4mjTYgbl1VGYm2cvq1EAq//hmCAAnOhU2PLXIAf/////41NU="
    );

/**
 * Mono, 24-bit at 44100 Hz, each point 100001 more than the last, from -2000000.
 */
export const create24BitFLAC = () =>
    decode(
        "ZkxhQ4AAACIQABAAAAAWAAAWCsRBcAAAAChbZOpAlvCitX7x7m27twGY//hpDAAnQxThe4DjAiEAP/////8Liw=="
    );

/**
 * 40 points of silence, mono, 16-bit at 22050 Hz.
 */
export const createSilentFLAC = () =>
    decode(
        "ZkxhQ4AAACIAKAAoAAAMAAAMBWIg8AAAACi798YHeWKnwoEU29EL6UfN//hmCAAnOgAAADJi"
    );

/**
 * Stereo, 16-bit at 22050 Hz.
 */
export const createStereoFLAC = () =>
    decode(
        "ZkxhQ4AAACIQABAAAAAfAAAfBWIi8AAAACioKo+7wftkVMe4aAuyu1XQ//hmGAAnmBU2PLXIAf/////4qgAH8GAH/////+Cg0Q=="
    );
