import {
    BasicInstrument,
    BasicInstrumentZone,
    BasicPreset,
    BasicPresetZone,
    BasicSample,
    type BasicSoundBank,
    CustomCurve,
    type Modulator
} from "spessasynth_core";
import {
    reorderInstrumentZones,
    ZONE_SORTING_FUNCTION
} from "../utils/reorder_zones.ts";
import { presetSorter } from "../utils/preset_sorter.ts";
import { nameSorter } from "../utils/name_sorter.ts";
import type { BankEntity } from "./bank_view.ts";
import type { ChangeSet } from "./change_set.ts";
import { getObjectId } from "../utils/object_id.ts";
import { isXGDrumBank } from "./xg_state.ts";
import { type BankFormat, detectBankFormat } from "./bank_format.ts";
import { getInitialWriteFormat, type WriteFormat } from "./persistence.ts";

/**
 * Inserts the item before the first item that sorts after it, and returns its index.
 * The list is sorted (renames do not move elements, which only makes the spot less exact), so a
 * binary search finds it. A paste of thousands of samples would be quadratic with a scan.
 */
function insertSorted<T>(list: T[], item: T, compare: (a: T, b: T) => number) {
    let low = 0;
    let high = list.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (compare(list[middle], item) > 0) {
            high = middle;
        } else {
            low = middle + 1;
        }
    }
    list.splice(low, 0, item);
    return low;
}

function removeFrom<T extends { name: string }>(list: T[], item: T) {
    const index = list.indexOf(item);
    if (index === -1) {
        throw new Error(`${item.name} does not exist in this sound bank.`);
    }
    list.splice(index, 1);
    return index;
}

/**
 * Sets the zones of an element, checking that each zone has the right type for it.
 */
function replaceZones(
    element: BasicPreset | BasicInstrument,
    zones: readonly (BasicPresetZone | BasicInstrumentZone)[]
) {
    if (element instanceof BasicInstrument) {
        const instrumentZones = zones.filter(
            (z) => z instanceof BasicInstrumentZone
        );
        if (instrumentZones.length !== zones.length) {
            throw new Error(`A zone does not fit ${element.name}.`);
        }
        element.zones = instrumentZones;
        return;
    }
    const presetZones = zones.filter((z) => z instanceof BasicPresetZone);
    if (presetZones.length !== zones.length) {
        throw new Error(`A zone does not fit ${element.name}.`);
    }
    element.zones = presetZones;
}

/**
 * Owns one sound bank and exposes the structural operations that history actions use.
 * It keeps the element lists sorted the way the editor shows them.
 */
export class BankDocument {
    public readonly bank: BasicSoundBank;
    /**
     * Changed only by `SetBankFormatAction`.
     */
    public format: BankFormat;
    /**
     * The format the next save writes, set by the session after a save. Whether the bank saves
     * as DLS decides if SF2 mode follows core's SF2 reader (resonance twins, the default list).
     */
    public writeFormat: WriteFormat;

    public constructor(bank: BasicSoundBank) {
        this.bank = bank;
        this.format = detectBankFormat(bank);
        this.writeFormat = getInitialWriteFormat(bank);
        this.sortElements();
    }

    /**
     * Refreshes the XG state after the preset was added or removed, and re-sorts the presets
     * when it changed, as drums sort last. Only a preset on an XG drum bank can change it.
     * Returns true when it re-sorted.
     */
    private updateXGState(preset: BasicPreset) {
        if (!isXGDrumBank(preset.bankMSB)) {
            return false;
        }
        const wasXG = this.bank.isXGBank;
        this.bank.flush(false);
        if (this.bank.isXGBank === wasXG) {
            return false;
        }
        this.presets.sort(presetSorter);
        return true;
    }

    public get presets() {
        return this.bank.presets;
    }

    public get instruments() {
        return this.bank.instruments;
    }

    public get samples() {
        return this.bank.samples;
    }

    /**
     * Whether the element is part of the bank (it may have been removed while selected).
     */
    public contains(entity: BankEntity) {
        if (entity instanceof BasicPreset) {
            return this.presets.includes(entity);
        }
        if (entity instanceof BasicInstrument) {
            return this.instruments.includes(entity);
        }
        return entity instanceof BasicSample && this.samples.includes(entity);
    }

    /**
     * Finds a preset by its view id, or undefined when it is not in the bank (any more).
     * For event handlers, which build actions from the core objects.
     */
    public getPreset(id: number) {
        return this.presets.find((p) => getObjectId(p) === id);
    }

    public getInstrument(id: number) {
        return this.instruments.find((i) => getObjectId(i) === id);
    }

    public getSample(id: number) {
        return this.samples.find((s) => getObjectId(s) === id);
    }

    public getBankName(unnamed: string) {
        const name = this.bank.soundBankInfo.name;
        return name.length > 0 ? name : unnamed;
    }

    public sortElements() {
        this.sortPresets();
        this.samples.sort(nameSorter);
        this.instruments.sort(nameSorter);
        for (const instrument of this.instruments) {
            this.sortZones(instrument);
        }
        for (const preset of this.presets) {
            this.sortZones(preset);
        }
    }

    /**
     * Re-sorts the presets after a MIDI patch change, which can also change the bank's XG state.
     */
    public sortPresets() {
        this.bank.flush(false);
        this.presets.sort(presetSorter);
    }

    /**
     * Puts the same presets back in a previous order. Presets that share a patch sort in no
     * fixed order, so undo restores the exact order instead of sorting again.
     */
    public setPresetOrder(presets: readonly BasicPreset[]) {
        const current = new Set(this.presets);
        if (
            presets.length !== current.size ||
            presets.some((p) => !current.has(p))
        ) {
            throw new Error("The preset order does not match the bank.");
        }
        // A copy, as the order may be the bank's own list. One by one, as spreading tens of
        // thousands of presets into a call overflows a Chromium Worker's stack
        const order = Array.from(presets);
        this.presets.length = 0;
        for (const preset of order) {
            this.presets.push(preset);
        }
        // The patch that undo put back can change the XG state too
        this.bank.flush(false);
    }

    public sortZones(element: BasicPreset | BasicInstrument) {
        if (element instanceof BasicInstrument) {
            element.zones = reorderInstrumentZones(element.zones);
        } else {
            element.zones = element.zones.slice().sort(ZONE_SORTING_FUNCTION);
        }
    }

    /**
     * Adds a sample in name order and returns its index.
     */
    public addSample(sample: BasicSample) {
        return insertSorted(this.samples, sample, nameSorter);
    }

    /**
     * Puts a removed sample back at its previous index.
     */
    public restoreSample(sample: BasicSample, index: number) {
        this.samples.splice(index, 0, sample);
    }

    /**
     * Removes a sample and returns its index. Its stereo link is kept, so undo restores it unchanged.
     */
    public removeSample(sample: BasicSample) {
        return removeFrom(this.samples, sample);
    }

    /**
     * Adds a new instrument in name order and returns its index.
     * Its zones linked their samples when they were created.
     */
    public addInstrument(instrument: BasicInstrument) {
        return insertSorted(this.instruments, instrument, nameSorter);
    }

    /**
     * Puts a removed instrument back at its previous index and links its samples again.
     */
    public restoreInstrument(instrument: BasicInstrument, index: number) {
        instrument.restore();
        this.instruments.splice(index, 0, instrument);
    }

    /**
     * Removes an unused instrument, unlinks its samples and returns its index.
     */
    public removeInstrument(instrument: BasicInstrument) {
        const index = this.instruments.indexOf(instrument);
        this.bank.deleteInstrument(instrument);
        return index;
    }

    /**
     * Adds a new preset in patch order.
     * Its zones linked their instruments when they were created.
     */
    public addPreset(preset: BasicPreset) {
        // The XG state decides where it goes, and it is computed with the preset in the bank
        this.presets.push(preset);
        if (this.updateXGState(preset)) {
            return;
        }
        this.presets.pop();
        insertSorted(this.presets, preset, presetSorter);
    }

    /**
     * Puts a removed preset back at its index. Re-sorting would not do, as presets with the same
     * patch keep the order they were added in.
     */
    public restorePreset(preset: BasicPreset, index: number) {
        preset.restore();
        this.presets.splice(index, 0, preset);
        this.updateXGState(preset);
    }

    /**
     * Removes a preset, unlinks its instruments and returns its index before removal.
     */
    public removePreset(preset: BasicPreset) {
        const index = this.presets.indexOf(preset);
        this.bank.deletePreset(preset);
        this.updateXGState(preset);
        return index;
    }

    /**
     * Removes a zone from an element, unlinks its child and returns the zone's index.
     */
    public removeZone(
        element: BasicPreset | BasicInstrument,
        zone: BasicPresetZone | BasicInstrumentZone
    ) {
        const index = element.zones.findIndex((z) => z === zone);
        if (index === -1) {
            throw new Error(`The zone does not belong to ${element.name}.`);
        }
        if (element instanceof BasicInstrument) {
            element.deleteZone(index, true);
        } else {
            element.deleteZone(index);
        }
        return index;
    }

    /**
     * Puts a removed zone back at the given index and links its child again.
     * Reusing the zone object keeps earlier history actions that point to it valid.
     */
    public restoreZone(
        element: BasicPreset | BasicInstrument,
        zone: BasicPresetZone | BasicInstrumentZone,
        index: number
    ) {
        const zones: (BasicPresetZone | BasicInstrumentZone)[] = [
            ...element.zones
        ];
        zones.splice(index, 0, zone);
        replaceZones(element, zones);
        zone.linkChild();
        // Removing the zone also unlinked its modulators from their custom curves
        zone.setModulators(zone.modulators);
    }

    /**
     * Replaces the element's zones with the same zones in a previous order.
     * Re-sorting zones with equal ranges is not stable, so undo restores the exact order instead.
     */
    public setZoneOrder(
        element: BasicPreset | BasicInstrument,
        zones: readonly (BasicPresetZone | BasicInstrumentZone)[]
    ) {
        const current = new Set<BasicPresetZone | BasicInstrumentZone>(
            element.zones
        );
        if (
            zones.length !== current.size ||
            zones.some((z) => !current.has(z))
        ) {
            throw new Error(`The zone order does not match ${element.name}.`);
        }
        replaceZones(element, zones);
    }

    /**
     * Makes the custom curves the modulators use the bank's own: a curve from elsewhere (a
     * paste from another bank, core's standard list) is swapped for an equal curve of the
     * bank, or for a new copy.
     * @returns the new copies, which the caller adds with `addCustomCurves`. An action does
     * this once and keeps them, so a redo brings back the same curves
     */
    public adoptCurves(modulators: Iterable<Modulator>) {
        const adopted = new Map<CustomCurve, CustomCurve>();
        const added = new Array<CustomCurve>();
        // Built when first needed, as a bank can hold over a hundred thousand curves
        let inBank: Set<CustomCurve> | undefined;
        let byName: Map<string, CustomCurve[]> | undefined;
        for (const modulator of modulators) {
            for (const source of [
                modulator.primarySource,
                modulator.secondarySource
            ]) {
                const { curve } = source;
                if (!(curve instanceof CustomCurve)) {
                    continue;
                }
                inBank ??= new Set(this.bank.customCurves);
                if (inBank.has(curve)) {
                    continue;
                }
                let own = adopted.get(curve);
                if (!own) {
                    if (!byName) {
                        byName = new Map();
                        for (const c of this.bank.customCurves) {
                            const sameName = byName.get(c.name);
                            if (sameName) {
                                sameName.push(c);
                            } else {
                                byName.set(c.name, [c]);
                            }
                        }
                    }
                    const named =
                        byName.get(curve.name) ?? new Array<CustomCurve>();
                    own = named.find((c) => c.isIdentical(curve));
                    if (!own) {
                        // It keeps its name, also when another curve has it, so the next paste
                        // uses this copy and does not add one more
                        own = new CustomCurve(curve.points, curve.name);
                        added.push(own);
                        named.push(own);
                        byName.set(curve.name, named);
                    }
                    adopted.set(curve, own);
                }
                source.curve = own;
            }
        }
        return added;
    }

    public addCustomCurves(curves: readonly CustomCurve[], changes: ChangeSet) {
        if (curves.length === 0) {
            return;
        }
        // Core's method takes the curves spread into the call and checks each against the
        // whole list, too much for a large paste into a bank with many curves
        const { customCurves } = this.bank;
        const inBank = new Set(customCurves);
        const count = customCurves.length;
        for (const curve of curves) {
            if (inBank.has(curve)) {
                continue;
            }
            customCurves.push(curve);
            inBank.add(curve);
        }
        if (customCurves.length > count) {
            changes.touchCurves();
        }
    }

    /**
     * Takes curves out of the bank that no modulator uses. The undo of `addCustomCurves` runs
     * after their users are gone.
     */
    public removeCustomCurves(
        curves: readonly CustomCurve[],
        changes: ChangeSet
    ) {
        if (curves.length === 0) {
            return;
        }
        const removed = new Set(curves);
        const { customCurves } = this.bank;
        this.bank.customCurves = customCurves.filter((c) => !removed.has(c));
        if (this.bank.customCurves.length < customCurves.length) {
            changes.touchCurves();
        }
    }

    /**
     * Puts the curve list back as it was before `removeCustomCurves`.
     */
    public restoreCustomCurves(
        curves: readonly CustomCurve[],
        changes: ChangeSet
    ) {
        this.bank.customCurves = [...curves];
        changes.touchCurves();
    }
}
