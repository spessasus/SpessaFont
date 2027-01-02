// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { type GeneratorType, GeneratorTypes } from "spessasynth_core";
import { TranslatedOptionsContext } from "../utils/translated_options/translated_options_context.ts";
import { DestinationPicker } from "./destination_picker.tsx";

const { pan, startAddrsOffset, filterType } = GeneratorTypes;

/**
 * The values the picker offers, and the one it shows.
 */
function renderPicker(
    isSFe: boolean,
    isPreset: boolean,
    destination: GeneratorType = pan
) {
    render(
        <TranslatedOptionsContext
            value={{
                controllers: [],
                destinations: [pan, startAddrsOffset, filterType].map(
                    (value) => ({ value, label: `Generator ${value}` })
                )
            }}
        >
            <DestinationPicker
                isSFe={isSFe}
                isPreset={isPreset}
                destination={destination}
                onChange={vi.fn()}
            />
        </TranslatedOptionsContext>
    );
    const select = screen.getByRole<HTMLSelectElement>("combobox");
    return {
        offered: [...select.options]
            .filter((o) => !o.disabled && !o.hidden)
            .map((o) => Number(o.value)),
        shown: Number(select.value)
    };
}

describe("DestinationPicker", () => {
    afterEach(cleanup);

    it("offers every destination in instruments", () => {
        expect(renderPicker(true, false).offered).toEqual([
            pan,
            startAddrsOffset,
            filterType
        ]);
    });

    it("offers no SFe destinations in SF2 mode", () => {
        expect(renderPicker(false, false).offered).toEqual([
            pan,
            startAddrsOffset
        ]);
    });

    it("offers no instrument destinations in preset zones", () => {
        expect(renderPicker(true, true).offered).toEqual([pan]);
    });

    it("still shows a destination it does not offer", () => {
        expect(renderPicker(true, true, startAddrsOffset).shown).toBe(
            startAddrsOffset
        );
    });
});
