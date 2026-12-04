import type { ReactNode } from "react";
import "./tool_section.css";
import "./tool_section_phone.css";

interface ToolSectionProps {
    title: string;
    children: ReactNode;
}

/**
 * A titled group of tools. Its buttons wrap.
 */
export function ToolSection({ title, children }: ToolSectionProps) {
    return (
        <div className="tool_section" role="group" aria-label={title}>
            <div className="tool_section_title" aria-hidden={true}>
                {title}
            </div>
            <div className="tool_section_tools">{children}</div>
        </div>
    );
}
