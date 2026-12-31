import { Tip } from "../../primitives/Tooltip";
import { cn } from "../../../lib/utils";
import type { NoteHeading } from "../../../lib/notes/note-outline";

export function NoteOutline({
    headings,
    currentId,
    onJump,
    className,
}: {
    headings: NoteHeading[];
    currentId: string | null;
    onJump: (heading: NoteHeading) => void;
    className?: string;
}) {
    if (headings.length === 0) {
        return (
            <p className={cn("px-4 py-3 text-[13px] text-twilight-text-muted", className)}>
                Headings you add show up here.
            </p>
        );
    }
    return (
        <nav aria-label="Note outline" className={cn("flex flex-col gap-0.5 p-2", className)}>
            {headings.map((heading) => (
                <Tip key={heading.id} label={heading.text}>
                    <button
                        type="button"
                        onClick={() => onJump(heading)}
                        aria-current={heading.id === currentId ? "location" : undefined}
                        style={{ paddingLeft: `${(Math.min(heading.level, 4) - 1) * 12 + 12}px` }}
                        className={cn(
                            "min-h-11 w-full cursor-pointer truncate rounded-xl pr-3 text-left text-[14px] transition-colors hover:bg-wash/[0.06] [[data-density=compact]_&]:min-h-9",
                            heading.id === currentId
                                ? "bg-wash/[0.05] font-medium text-twilight-text"
                                : "text-twilight-text-soft hover:text-twilight-text",
                        )}
                    >
                        {heading.text}
                    </button>
                </Tip>
            ))}
        </nav>
    );
}
