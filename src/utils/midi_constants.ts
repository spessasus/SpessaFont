import { type MIDIController, MIDIControllers } from "spessasynth_core";

/**
 * SF2 (section 8.2.1) calls these controllers illegal or reserved, as they are MIDI functions or the
 * low bytes of other controllers (CC 32 to 63). A modulator that uses one is ignored, in SFe files
 * too (SFe 4.0, section 7.4).
 */
export const ILLEGAL_CC_DESTINATIONS: readonly number[] = [
    0,
    6,
    ...Array.from({ length: 32 }, (_, i) => 32 + i),
    98,
    99,
    100,
    101,
    120,
    121,
    122,
    123,
    124,
    125,
    126,
    127
];

const MODULABLE_CCS = new Array<number>();
for (let i = 0; i < 128; i++) {
    if (!ILLEGAL_CC_DESTINATIONS.includes(i)) {
        MODULABLE_CCS.push(i);
    }
}

export const CC_TOGGLES: MIDIController[] = [
    MIDIControllers.sustainPedal,
    MIDIControllers.portamentoOnOff,
    MIDIControllers.sostenutoPedal,
    MIDIControllers.softPedal,
    MIDIControllers.legatoFootswitch,
    MIDIControllers.hold2Pedal
];

export { MODULABLE_CCS };
