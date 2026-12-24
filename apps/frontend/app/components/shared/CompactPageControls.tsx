import type { ReactNode } from "react";

interface CompactPageControlsProps {
    primaryControl?: ReactNode;
    secondaryControl?: ReactNode;
    controlsTrigger?: ReactNode;
    sticky?: boolean;
    compressedOnScroll?: boolean;
    className?: string;
}

function controlSlot(control: ReactNode, className: string) {
    return control ? <div className={className}>{control}</div> : null;
}

export function CompactPageControls({
    primaryControl,
    secondaryControl,
    controlsTrigger,
    sticky = false,
    compressedOnScroll = false,
    className = "",
}: CompactPageControlsProps) {
    if (!primaryControl && !secondaryControl && !controlsTrigger) {
        return null;
    }

    return (
        <div
            data-sticky={sticky ? "true" : "false"}
            data-compressed-on-scroll={compressedOnScroll ? "true" : "false"}
            className={[
                "flex min-h-11 items-center gap-2 overflow-hidden rounded-[1.35rem] border border-twilight-border/40 bg-wash/[0.03] p-1.5 backdrop-blur-xl",
                sticky ? "supports-[backdrop-filter]:bg-twilight-deep/55" : "",
                className,
            ]
                .join(" ")
                .trim()}
        >
            {controlSlot(primaryControl, "min-w-0 flex-1 [&>*]:w-full")}

            {controlSlot(secondaryControl, "shrink-0 [&>*]:max-w-full")}

            {controlSlot(controlsTrigger, "shrink-0 [&>*]:max-w-full")}
        </div>
    );
}
