import type { ReactNode } from "react";
import * as Popover from "../primitives/Popover";

/** "+N more", opening the chips that did not fit. */
export function MorePopover({ count, className, children }: { count: number; className: string; children: ReactNode }) {
    return (
        <Popover.Root>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    onClick={(e) => e.stopPropagation()}
                    className={`text-[11px] text-twilight-text-muted hover:text-accent-primary transition-colors cursor-pointer px-1 py-0.5 ${className}`}
                >
                    +{count} more
                </button>
            </Popover.Trigger>
            <Popover.Content side="bottom" align="start" className="w-64 p-2 flex flex-col gap-[3px]">
                {children}
            </Popover.Content>
        </Popover.Root>
    );
}
