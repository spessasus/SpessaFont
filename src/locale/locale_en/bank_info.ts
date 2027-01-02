export const BankInfoLocale = {
    name: "Bank's name",
    engineer: "Engineer",
    creationDate: "Creation Date",
    product: "Product",
    copyright: "Copyright",
    subject: "Subject",
    description: "Description",

    stats: "Information:",
    version: "Version:",
    software: "Software:",
    engine: "Sound Engine:",

    samples: "Samples:",
    instruments: "Instruments:",
    presets: "Presets:",
    unnamed: "Unnamed",

    compressed: "Compressed:",
    count: "Count:",
    generatorCount: "Generator Count:",
    modulatorCount: "Modulator Count:",
    defaultModulatorsForBank: "Default Modulators for <bank>{{name}}</bank>:",
    defaultModulators: "Default Modulators:",
    resetDefaultModulators: "Reset to Defaults",
    format: {
        label: "Format",
        sf2: "SoundFont 2",
        sfe: "SFe",
        hideSFeData:
            "This bank has SFe generators, modulators or curves. SoundFont 2 mode hides them, and saving as anything other than SFe removes them!",
        switchToSF2: "Switch to SoundFont 2",
        twinPaste:
            "What you are adding plays CC 71 (resonance) differently in a SoundFont 2 bank. Convert {{name}} to SFe to keep it as it was?",
        convertToSFe: "Convert to SFe",
        switchedOnPaste:
            "What you added or changed uses SFe data, so the bank is now in SFe mode.",
        switchedOnSave: "Saved as SFe, so the bank is now in SFe mode."
    },
    checkButton: "Problems:",
    check: {
        title: "Problems: {{count}}",
        noIssues: "Nothing found. The bank looks fine.",
        duplicatePatch:
            "These presets share the patch {{patch}}, so only one plays:",
        duplicateZone: "Plays {{zone}} twice the same way:",
        emptyElement: "Has no zones and plays nothing:",
        unusedInstrument: "Not used by any preset:",
        unusedSample: "Not used by any instrument:",
        loopOutside: "The loop goes past the end of the sample:",
        fixLoop: "Fix the loop",
        stereoOneSided: "Linked to a sample that is not linked back:",
        stereoRate: "A stereo pair with different sample rates:",
        stereoLength: "A stereo pair with different lengths:",
        longName:
            "Longer than {{length}} bytes (letters like ż or 日 take two or more). Players other than SpessaSynth show only the first {{length}} in SF2 and SF3 files:",
        cutName:
            "Longer than {{length}} bytes (letters like é, ż or 日 take two or more), which SF2, SF3 and SFe saves cut (DLS keeps the whole name):",
        unusedCurves:
            "Nothing uses some of the custom curves, which only SFe saves keep.",
        bankNumberLost: "Has bank numbers that an SF2 or SF3 save changes:",
        sfeOnlyData:
            "Uses SFe generators, modulators or loops, which only SFe saves keep:",
        sfeDefaultModulators:
            "Some default modulators use SFe generators or curves, which only SFe saves keep.",
        ignoredDefaultModulators:
            "Some default modulators do nothing: SpessaSynth ignores their source or destination.",
        ignoredModulator:
            "Has modulators that SpessaSynth ignores (a link to another modulator, a reserved controller, or a destination that cannot be modulated):",
        showAll: "Show all {{count}}"
    }
};
