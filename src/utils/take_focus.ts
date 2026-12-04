import { flushSync } from "react-dom";

/**
 * Gives an element the focus before a press on it does anything. A field applies its typed text
 * when it loses the focus, which the browser does only after the event. The press then starts from
 * the changed value.
 */
export function takeFocus(element: HTMLElement) {
    flushSync(() => element.focus({ preventScroll: true }));
}
