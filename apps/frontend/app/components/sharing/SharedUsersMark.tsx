import type { HTMLAttributes, ReactNode } from "react";
import { Users } from "lucide-react";
import { Tip } from "../primitives/Tooltip";

/** The "this is shared" glyph with its tooltip, followed by whoever it's worth naming. */
export function SharedUsersMark({
    tip,
    className,
    children,
    ...attrs
}: { tip: string; className: string; children: ReactNode } & HTMLAttributes<HTMLSpanElement> & {
        "data-no-dnd"?: string;
    }) {
    return (
        <span
            data-no-open="true"
            {...attrs}
            className={`inline-flex shrink-0 items-center gap-1 text-twilight-text-muted ${className}`}
        >
            <Tip label={tip}>
                <span className="inline-flex items-center" aria-label={tip}>
                    <Users size={12} aria-hidden="true" className="shrink-0" />
                </span>
            </Tip>
            {children}
        </span>
    );
}
