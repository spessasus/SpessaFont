// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen
} from "@testing-library/react";
import { VirtualItemList } from "./virtual_item_list.tsx";

const ROW_HEIGHT = 30;
const ITEMS = Array.from({ length: 1000 }, (_, i) => ({ name: `Item ${i}` }));

// jsdom has no layout, so the scroller and the rows get the sizes the virtualizer reads
const SIZES = {
    clientHeight: { className: "menu_list_scrollable", size: 300 },
    offsetHeight: { className: "virtual_item", size: ROW_HEIGHT }
};
const originals = Object.keys(SIZES).map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)
}));

beforeEach(() => {
    for (const [key, { className, size }] of Object.entries(SIZES)) {
        Object.defineProperty(HTMLElement.prototype, key, {
            configurable: true,
            get(this: HTMLElement) {
                return this.classList.contains(className) ? size : 0;
            }
        });
    }
});

afterEach(() => {
    cleanup();
    for (const { key, descriptor } of originals) {
        if (descriptor) {
            Object.defineProperty(HTMLElement.prototype, key, descriptor);
        } else {
            // jsdom defines it on Element, which shows through again
            Reflect.deleteProperty(HTMLElement.prototype, key);
        }
    }
});

function renderList() {
    render(
        <VirtualItemList
            items={ITEMS}
            focusedItem={undefined}
            rowEstimate={ROW_HEIGHT}
            renderItem={(item) => <button type="button">{item.name}</button>}
        />
    );
    const scroller = document.querySelector(".menu_list_scrollable");
    if (!(scroller instanceof HTMLElement)) {
        throw new TypeError("No scroller");
    }
    let scrollTop = 0;
    Object.defineProperty(scroller, "scrollTop", {
        get: () => scrollTop,
        set: (value: number) => {
            scrollTop = value;
        }
    });
    const scrollTo = (top: number) => {
        act(() => {
            scrollTop = top;
            fireEvent.scroll(scroller);
        });
    };
    return { scroller, scrollTo };
}

describe("VirtualItemList", () => {
    it("keeps the focused row and its neighbours when it scrolls away", () => {
        const { scrollTo } = renderList();
        const row = screen.getByRole("button", { name: "Item 2" });
        act(() => {
            row.focus();
        });

        scrollTo(600 * ROW_HEIGHT);

        expect(screen.getByRole("button", { name: "Item 600" })).toBeTruthy();
        expect(document.activeElement).toBe(row);
        expect(row.isConnected).toBe(true);
        const names = [...document.querySelectorAll("button")].map(
            (b) => b.textContent
        );
        // In the page order, which is the Tab order
        expect(names.slice(0, 3)).toEqual(["Item 1", "Item 2", "Item 3"]);
    });

    it("keeps the row for the focus to come back after it left the list", () => {
        const { scrollTo } = renderList();
        const outside = document.createElement("button");
        document.body.append(outside);
        const row = screen.getByRole("button", { name: "Item 2" });
        act(() => {
            row.focus();
        });
        act(() => {
            outside.focus();
        });

        scrollTo(600 * ROW_HEIGHT);

        expect(row.isConnected).toBe(true);
        outside.remove();
    });
});
