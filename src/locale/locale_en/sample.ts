export const SampleLocale = {
    sampleName: "Sample Name",
    sampleRate: "Sample Rate (Hz)",
    loopStart: "Loop Start",
    loopEnd: "Loop End",
    originalKey: "Original Key",
    centCorrection: "Cent Correction",
    type: "Type",
    link: "Link",
    unlinked: "Unlinked",
    pickPartner: "Pick the other half of the stereo pair",
    waveZoomPercent: "Wave Zoom: {{percent}}%",
    audioReadFailed: "The sample's audio could not be read: {{message}}",
    lengthFrames: "Length: {{frames}}",
    loopFrames: "Loop: {{frames}}",
    seconds: "{{seconds}} s",
    milliseconds: "{{milliseconds}} ms",
    types: {
        invalid: "Invalid",
        mono: "Mono",
        left: "Left",
        right: "Right",
        linked: "Linked",
        romMono: "ROM Mono",
        romLeft: "ROM Left",
        romRight: "ROM Right",
        romLinked: "ROM Linked"
    },

    tools: {
        play: "Play",
        playLooped: "Play Looped",
        stop: "Stop",
        wavExport: "WAV Export",
        wavExportLoop: "WAV Export (Loop)",
        replaceAudio: "Replace Audio",
        normalize: "Normalize",
        autoLoop: "Auto Loop",
        autoLoopTitle:
            "Find loop points in the sustain and crossfade the loop so it plays without a click",
        tooShortToLoop: "The sample is too short to loop.",
        nothingToNormalize:
            "The audio is silent, there is nothing to normalize.",
        failed: "Could not process the sample audio.",
        loading: "Loading…",
        invalidAudioFile: "Invalid audio file",
        tooManyChannels: "Too many channels"
    },

    equalizer: {
        title: "Equalizer",
        band: "{{frequency}} Hz band (dB)",
        gain: "Gain",
        gainDb: "Gain (dB)",
        preview: "Preview",
        reset: "Reset",
        apply: "Apply",
        clipping:
            "The result is louder than full scale and will clip when saved. Normalize it or lower the gain.",
        clipped:
            "The result was louder than full scale, so its peaks were cut off. Undo and lower the gain to keep them."
    },

    importedSamples_one: "Imported {{count}} file as a sample.",
    importedSamples_other: "Imported {{count}} files as samples.",
    makeInstrument: "Make an Instrument from Them",
    notNow: "Not now",
    importedSamplesGone: "The imported samples are no longer in the bank.",
    importingSamples: "Importing audio files ({{done}} of {{total}})…",
    importFailed_one: "{{count}} file could not be imported: {{names}}",
    importFailed_other: "{{count}} files could not be imported: {{names}}",
    newInstrumentFromSample: "New Instrument from This Sample",
    notLinkedToInstrument: "Not used by an Instrument yet.",
    usedBy: "Used by:",
    compressedSample: "Compressed Sample",
    deleteSample: "Delete Sample"
};
