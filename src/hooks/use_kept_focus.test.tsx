// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useKeptFocus } from "./use_kept_focus.ts";

afterEach(cleanup);

/**
 * Buttons that disappear or get disabled with their own click, and one outside.
 */
function Panel() {
    const placeRef = useRef<HTMLDivElement>(null);
    const focusHandlers = useKeptFocus(() => placeRef.current);
    const [isRemoved, setIsRemoved] = useState(false);
    const [isDisabled, setIsDisabled] = useState(false);
    const [, setCount] = useState(0);
    return (
        <>
            <div {...focusHandlers}>
                <div ref={placeRef} tabIndex={-1} data-testid="place" />
                {isRemoved ? null : (
                    <button type="button" onClick={() => setIsRemoved(true)}>
                        Remove
                    </button>
                )}
                <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setIsDisabled(true)}
                >
                    Disable
                </button>
            </div>
            <button type="button" onClick={() => setCount((c) => c + 1)}>
                Outside
            </button>
        </>
    );
}

describe("useKeptFocus", () => {
    it.each(["Remove", "Disable"])(
        "keeps the focus inside after %s takes its own button away",
        (name) => {
            render(<Panel />);
            const button = screen.getByRole("button", { name });
            button.focus();
            fireEvent.click(button);
            expect(document.activeElement).toBe(screen.getByTestId("place"));
        }
    );

    it("leaves the focus alone once it moved out", () => {
        render(<Panel />);
        screen.getByRole("button", { name: "Remove" }).focus();
        const outside = screen.getByRole("button", { name: "Outside" });
        outside.focus();
        outside.blur();
        fireEvent.click(outside);
        expect(document.activeElement).toBe(document.body);
    });
});
