import { describe, expect, it } from "vitest";
import { CustomCurve, SoundBankLoader } from "spessasynth_core";
import { createTestSession, getMirror } from "../test_utils/bank_fixture.ts";
import { STRAIGHT_LINE } from "../curve_editor/curve_points.ts";
import { hasTextOutsideLatin1 } from "./latin1_text.ts";

describe("hasTextOutsideLatin1", () => {
    it("accepts Latin-1 names", () => {
        const { bank } = createTestSession().document;
        bank.presets[0].name = "Piano à la française";
        expect(hasTextOutsideLatin1(bank, true)).toBe(false);
    });

    it("finds Polish and CJK text in names and bank info", () => {
        const sample = createTestSession().document.bank;
        sample.samples[0].name = "Próbka ąę";
        expect(hasTextOutsideLatin1(sample, false)).toBe(true);

        const curve = createTestSession().document.bank;
        curve.customCurves.push(
            new CustomCurve(STRAIGHT_LINE, "Krzywa wysokości")
        );
        expect(hasTextOutsideLatin1(curve, true)).toBe(true);
        expect(hasTextOutsideLatin1(curve, false)).toBe(false);

        const info = createTestSession().document.bank;
        info.soundBankInfo.comment = "钢琴";
        expect(hasTextOutsideLatin1(info, false)).toBe(true);
    });

    it("matches what core cannot write back", () => {
        // The mirror has the sample data, so it is what gets written
        const { bank } = getMirror(createTestSession());
        bank.presets[0].name = "Żółw";
        const loaded = SoundBankLoader.fromArrayBuffer(bank.writeSF2());
        expect(loaded.presets.some((p) => p.name === "Żółw")).toBe(false);
    });
});
