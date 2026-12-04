import "./virtual_item_list.css";
import type { AriaRole, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { getObjectId } from "../utils/object_id.ts";
import { DRAG_SCROLL_ATTRIBUTE } from "../drag_and_drop/drag_controller.ts";

const DEFAULT_ROW_ESTIMATE = 30;
const OVERSCAN = 5;
/**
 * The rows mark the button that takes the focus with this attribute.
 */
const ROW_FOCUS_SELECTOR = "[data-list-row]";

/**
 * Asks a list to move the keyboard focus to an item's row. A new object for each request, so
 * the list carries it out once.
 */
export interface FocusRequest {
    readonly item: object;
}

interface VirtualItemListProps<T extends object> {
    items: readonly T[];
    /**
     * The item to keep in view. The list scrolls to it when it changes or moves.
     */
    focusedItem: T | undefined;
    /**
     * Focuses the requested item's row once it is rendered (after the scroll to it).
     */
    focusRequest?: FocusRequest | null;
    /**
     * Gets the item's index in `items` too, for rows that announce their position.
     */
    renderItem: (item: T, index: number) => ReactNode;
    /**
     * The row height in pixels before a row is measured.
     */
    rowEstimate?: number;
    /**
     * A role for the rows' container, such as "list" for rows that are list items. The
     * scroller around it takes the focus, so a role above it would not own the rows.
     */
    groupRole?: AriaRole;
}

/**
 * A scrollable list that only renders the visible rows, keyed by item identity.
 */
export function VirtualItemList<T extends object>({
    items,
    focusedItem,
    focusRequest = null,
    renderItem,
    rowEstimate = DEFAULT_ROW_ESTIMATE,
    groupRole
}: VirtualItemListProps<T>) {
    const parentRef = useRef<HTMLDivElement>(null);
    // A list that mounts later (an opened section) does not take an old request
    const handledRequest = useRef(focusRequest);
    // The last focused row stays rendered when it scrolls away, or the focus would fall to
    // the page, where Escape misses the dialog around the list and the list shortcuts act.
    // It is not let go on blur: switching windows blurs it too, and a menu or a toast that
    // took the focus gives it back to the row. The cost is three more rows in the page, and
    // one more render of the list when the focus moves to another row
    const [focusHolder, setFocusHolder] = useState<T | null>(null);
    const holderIndex = focusHolder ? items.indexOf(focusHolder) : -1;
    if (focusHolder && holderIndex === -1) {
        // Its item left the list (deleted or filtered out), so there is no row to keep
        setFocusHolder(null);
    }
    // The virtualizer lays out every row again when it gets another function
    const getItemKey = useCallback(
        (index: number) => getObjectId(items[index]),
        [items]
    );
    const virtualizer = useVirtualizer({
        count: items.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => rowEstimate,
        overscan: OVERSCAN,
        getItemKey,
        rangeExtractor: (range) => {
            const indexes = defaultRangeExtractor(range);
            if (holderIndex === -1) {
                return indexes;
            }
            // Its neighbours too, so Tab and Shift+Tab go on from it. Sorted, as the order of
            // the rows in the page is the Tab order
            const kept = new Set(indexes);
            const first = Math.max(0, holderIndex - 1);
            const last = Math.min(range.count - 1, holderIndex + 1);
            for (let i = first; i <= last; i++) {
                kept.add(i);
            }
            return [...kept].sort((a, b) => a - b);
        }
    });

    const focusedIndex = focusedItem ? items.indexOf(focusedItem) : -1;
    useEffect(() => {
        if (focusedIndex !== -1) {
            // "auto" only scrolls when the item is out of view, so clicks do not jump
            virtualizer.scrollToIndex(focusedIndex, { align: "auto" });
        }
    }, [focusedIndex, virtualizer]);

    // The requested row may only mount after the scroll, so it is focused when it attaches
    const attachFocusedRow = (element: HTMLDivElement | null) => {
        virtualizer.measureElement(element);
        if (
            !element ||
            focusRequest?.item !== focusedItem ||
            handledRequest.current === focusRequest
        ) {
            return;
        }
        handledRequest.current = focusRequest;
        element
            .querySelector<HTMLElement>(ROW_FOCUS_SELECTOR)
            ?.focus({ preventScroll: true });
    };

    return (
        <div
            className={"menu_list_scrollable"}
            ref={parentRef}
            // Chromium gives a scroller without focusable rows a Tab stop of its own, which in
            // the element picker came between the search and Cancel. The rows handle the keys
            tabIndex={-1}
            {...{ [DRAG_SCROLL_ATTRIBUTE]: true }}
        >
            <div
                className={"item_group"}
                role={groupRole}
                style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
                {virtualizer.getVirtualItems().map((row) => (
                    <div
                        key={row.key}
                        ref={
                            row.index === focusedIndex
                                ? attachFocusedRow
                                : virtualizer.measureElement
                        }
                        data-index={row.index}
                        className={"virtual_item"}
                        onFocus={() => setFocusHolder(items[row.index])}
                        style={{ transform: `translateY(${row.start}px)` }}
                    >
                        {renderItem(items[row.index], row.index)}
                    </div>
                ))}
            </div>
        </div>
    );
}
