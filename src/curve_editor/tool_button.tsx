import type { ReactNode } from "react";
import "./tool_button.css";

interface ToolButtonProps {
    label: string;
    /**
     * What the tool does, when the label does not say it all.
     */
    hint?: string;
    /**
     * Set for a tool whose result can still be adjusted.
     */
    isActive?: boolean;
    /**
     * A picture next to the label.
     */
    children?: ReactNode;
    onClick: () => void;
}

export function ToolButton({
    label,
    hint,
    isActive,
    children,
    onClick
}: ToolButtonProps) {
    return (
        <button
            type="button"
            className="pretty_button hover_brightness responsive_button tool_button"
            title={hint}
            aria-pressed={isActive}
            onClick={onClick}
        >
            {children}
            {label}
        </button>
    );
}
