import { describe, expect, it } from "vitest";
import { cutText, getFreeName, getUTF8Size } from "./element_name.ts";

describe("cutText", () => {
    it("keeps a text that fits", () => {
        for (const text of ["", "Piano", "ż".repeat(20), "😀".repeat(10)]) {
            expect(cutText(text, 40)).toBe(text);
        }
    });

    it("leaves out a character that does not fit as a whole", () => {
        expect(cutText("x".repeat(41), 40)).toBe("x".repeat(40));
        expect(cutText("x" + "ż".repeat(20), 40)).toBe("x" + "ż".repeat(19));
        expect(cutText("钢琴".repeat(7), 40)).toBe("钢琴".repeat(6) + "钢");
        expect(cutText("xx" + "😀".repeat(10), 40)).toBe("xx" + "😀".repeat(9));
    });
});

describe("getFreeName", () => {
    it("leaves room for the number in the bytes a file has", () => {
        const name = "ż".repeat(20);
        const free = getFreeName(name, (n) => n === name);
        expect(free).toBe("ż".repeat(18) + "-1");
        expect(getUTF8Size(free)).toBeLessThanOrEqual(40);
    });

    it("still has room for the L or R of a stereo sample with a longer number", () => {
        const name = "x".repeat(39);
        const taken = new Set([name]);
        for (let i = 0; i < 120; i++) {
            const free = getFreeName(name, (n) => taken.has(n));
            expect(getUTF8Size(free)).toBe(39);
            expect(taken.has(free)).toBe(false);
            taken.add(free);
        }
        expect(taken.has("x".repeat(35) + "-120")).toBe(true);
    });
});
