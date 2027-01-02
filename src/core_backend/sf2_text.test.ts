import { describe, expect, it } from "vitest";
import { SoundBankLoader, type SoundBankInfoData } from "spessasynth_core";
import { createTestSession, getMirror } from "../test_utils/bank_fixture.ts";
import { getSF2TextSize, hasCutInfoText } from "./sf2_text.ts";

describe("names", () => {
    // Core writes names of 40 bytes, so these fill a file's space for them
    const names = ["Żółw-".repeat(5), "é".repeat(40), "Ã©".repeat(10), "钢琴"];

    it.each(names)("come back from an SF2 file: %s", (name) => {
        // The mirror has the sample data, so it is what gets written
        const { bank } = getMirror(createTestSession());
        expect(getSF2TextSize(name)).toBeLessThanOrEqual(40);
        bank.presets[0].name = name;
        const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF2());
        expect(loaded.presets.map((p) => p.name)).toContain(name);
    });

    it.each(names)("are cut one character later: %s", (name) => {
        const { bank } = getMirror(createTestSession());
        const long = name + "x".repeat(41 - getSF2TextSize(name));
        expect(getSF2TextSize(long)).toBe(41);
        bank.presets[0].name = long;
        const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF2());
        expect(loaded.presets.map((p) => p.name)).toContain(long.slice(0, -1));
    });
});

/**
 * Writes the bank as SF2 after `change`, and tells whether a text came back different and
 * whether `hasCutInfoText` expected it.
 */
function compareWithCore(change: (info: SoundBankInfoData) => void) {
    const { bank } = getMirror(createTestSession());
    change(bank.soundBankInfo);
    const before = { ...bank.soundBankInfo };
    const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF2());
    const after = loaded.soundBankInfo;
    const subjectComment = before.subject
        ? (before.comment ? before.comment + "\n" : "") + before.subject
        : before.comment;
    return {
        isCut:
            after.name !== before.name ||
            after.engineer !== before.engineer ||
            after.comment !== subjectComment,
        expected: hasCutInfoText(before)
    };
}

describe("hasCutInfoText", () => {
    it("agrees with core's writer at the byte limits", () => {
        const names: [string, boolean][] = [
            // 255 Latin-1 letters take a byte each, one more is cut
            ["é".repeat(255), false],
            ["é".repeat(256), true],
            // Polish letters take two bytes in UTF-8
            ["ą".repeat(127), false],
            ["ą".repeat(128), true],
            // Latin-1 that is also valid UTF-8 ("Ã©" reads as "é") is written as UTF-8
            ["Ã©".repeat(63), false],
            ["Ã©".repeat(64), true]
        ];
        for (const [name, isCut] of names) {
            const result = compareWithCore((info) => {
                info.name = name;
            });
            expect(result, name).toEqual({ isCut, expected: isCut });
        }
    });

    it("counts the subject in the comment", () => {
        const fits = compareWithCore((info) => {
            info.comment = "a".repeat(60_000);
            info.subject = "b".repeat(5534);
        });
        expect(fits).toEqual({ isCut: false, expected: false });
        const cut = compareWithCore((info) => {
            info.comment = "a".repeat(60_000);
            info.subject = "b".repeat(5535);
        });
        expect(cut).toEqual({ isCut: true, expected: true });
    });
});
