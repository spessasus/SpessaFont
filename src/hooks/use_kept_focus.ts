import type * as React from "react";
import { useEffect, useRef } from "react";

/**
 * Keeps the keyboard focus inside an element when the focused control disappears, gets disabled or
 * lets go of it (a field after Enter or Escape). It would fall to the page, where the element
 * list's shortcuts run and Delete removes the shown preset or instrument.
 * @param find the element that takes the focus then
 * @returns the handlers for the element around the controls
 */
export function useKeptFocus(find: () => HTMLElement | null | undefined) {
    const insideRef = useRef(false);
    // After every render, as any of them can take the focused control away
    useEffect(() => {
        if (!insideRef.current) {
            return;
        }
        const active = document.activeElement;
        if (
            active === null ||
            active === document.body ||
            active.matches(":disabled")
        ) {
            find()?.focus({ preventScroll: true });
        }
    });
    return {
        onFocus: () => {
            insideRef.current = true;
        },
        // A control that disappears raises no event here
        onBlur: ({ target, relatedTarget }: React.FocusEvent) => {
            insideRef.current = false;
            // When the window loses the focus, the control stays the active one
            if (relatedTarget === null && document.activeElement !== target) {
                find()?.focus({ preventScroll: true });
            }
        }
    };
}
