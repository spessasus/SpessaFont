export const CurveEditorLocale = {
    title: "Edit curve",
    back: "Back",
    name: "Curve name",
    newCurve: "New curve",
    standardHint:
        "This is a standard curve. Your first change makes a custom curve from it.",
    unused: "No modulator uses this curve",
    usedBy_one: "Used by {{count}} modulator",
    usedBy_other: "Used by {{count}} modulators",
    bipolarScale: "Bipolar scale",
    useCopy: "Use a copy here",
    useCopyHint:
        "Gives this modulator a curve of its own, so the other modulators keep this one.",
    graph: "Curve. The arrow keys move the selected points, Page Up and Page Down select another point and Delete removes it.",
    readout: "{{input}} → {{output}}%",
    percent: "{{percent}}%",

    mode: {
        label: "What a press on the curve does",
        points: "Points",
        draw: "Draw",
        select: "Select",
        pointsHint: "Press the curve to add a point. Drag a point to move it.",
        drawHint: "Draw the curve by hand.",
        selectHint: "Drag a box around points to select them."
    },

    snap: {
        label: "Snap",
        off: "Off",
        values: "Whole values",
        grid: "Grid"
    },

    point: {
        position: "Point {{number}} of {{count}}",
        selected_one: "{{count}} point selected",
        selected_other: "{{count}} points selected",
        count_one: "{{count}} point",
        count_other: "{{count}} points",
        previous: "Previous point",
        next: "Next point",
        input: "Input",
        output: "Output",
        inputDown: "Lower the input",
        inputUp: "Raise the input",
        outputDown: "Lower the output",
        outputUp: "Raise the output",
        delete: "Delete"
    },

    tools: {
        wholeCurve: "The tools change the whole curve.",
        selectedPart: "The tools change the selected part.",
        shapes: "Shapes",
        linear: "Linear",
        concave: "Concave",
        convex: "Convex",
        sCurve: "S-curve",
        steps: "Steps",
        strength: "Strength: {{percent}}%",
        stepCount: "Steps: {{count}}",
        flip: "Flip",
        reverse: "Reverse",
        reverseHint: "Swaps left and right",
        upsideDown: "Upside down",
        upsideDownHint: "Swaps top and bottom",
        mirrorLeft: "Mirror left half",
        mirrorLeftHint: "Copies the left half onto the right one, mirrored",
        mirrorRight: "Mirror right half",
        mirrorRightHint: "Copies the right half onto the left one, mirrored",
        scale: "Output range",
        lowest: "Lowest output",
        highest: "Highest output",
        fit: "Fit",
        fitHint: "Stretches the curve to this output range",
        clean: "Smooth and simplify",
        smooth: "Smooth",
        smoothHint: "Rounds off corners. Use it again for more.",
        simplify: "Simplify",
        simplifyHint: "Removes points that barely change the curve",
        nothingChanged: "Nothing was changed."
    },

    text: {
        button: "Edit as text…",
        title: "Curve as text",
        hint: "One point per line: the input from 0 to 128 (127 is the highest MIDI value), then the output from {{lowest}} to 100%. You can copy the text to another curve or paste two columns from a spreadsheet.",
        points: "Points",
        badLine:
            "Line {{line}} is not an input from 0 to 128 and an output from {{lowest}} to 100.",
        tooFew: "A curve needs at least two points.",
        tooMany: "That is more points than a curve can have."
    },

    list: {
        title: "Custom Curves",
        stat: "Custom Curves:",
        new: "New",
        uses: "Uses: {{count}}",
        edit: "Edit {{name}}",
        duplicate: "Duplicate {{name}}",
        delete: "Delete {{name}}",
        deleteUsed: "A curve can be deleted when no modulator uses it",
        deleteUnused: "Delete unused ({{count}})",
        empty: "This bank has no custom curves. Make one here, or edit a modulator's curve."
    }
};
