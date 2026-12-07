import { describe, expect, it } from "vitest";
import {
    CustomCurve,
    SoundBankLoader,
    type SoundBankInfoData
} from "spessasynth_core";
import { createTestSession, getMirror } from "../test_utils/bank_fixture.ts";
import { STRAIGHT_LINE } from "../curve_editor/curve_points.ts";
import { hasCutInfoText, hasNameOutsideLatin1 } from "./latin1_text.ts";

describe("hasNameOutsideLatin1", () => {
    it("accepts Latin-1 names", () => {
        const { bank } = createTestSession().document;
        bank.presets[0].name = "Piano à la française";
        expect(hasNameOutsideLatin1(bank, true)).toBe(false);
    });

    it("finds Polish and CJK text in names, and curve names only in SFe mode", () => {
        const sample = createTestSession().document.bank;
        sample.samples[0].name = "Próbka ąę";
        expect(hasNameOutsideLatin1(sample, false)).toBe(true);

        const curve = createTestSession().document.bank;
        curve.customCurves.push(
            new CustomCurve(STRAIGHT_LINE, "Krzywa wysokości")
        );
        expect(hasNameOutsideLatin1(curve, true)).toBe(true);
        expect(hasNameOutsideLatin1(curve, false)).toBe(false);
    });

    it("leaves the bank info alone, which core writes as UTF-8", () => {
        const { bank } = getMirror(createTestSession());
        bank.soundBankInfo.comment = "钢琴";
        expect(hasNameOutsideLatin1(bank, false)).toBe(false);
        const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF2());
        expect(loaded.soundBankInfo.comment).toBe("钢琴");
    });

    it("matches what core cannot write back", () => {
        // The mirror has the sample data, so it is what gets written
        const { bank } = getMirror(createTestSession());
        bank.presets[0].name = "Żółw";
        const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF2());
        expect(loaded.presets.some((p) => p.name === "Żółw")).toBe(false);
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
