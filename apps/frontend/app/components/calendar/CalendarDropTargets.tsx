import { type CSSProperties, type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
    type CalendarDropPreview,
    buildCalendarAllDayDropId,
    buildCalendarColumnDropId,
    getDropMinutesLabel,
} from "../../lib/utils/calendar/calendar-dnd";
import { DAY_GRID_HEIGHT, SLOT_PX, minuteToPx } from "../../lib/utils/calendar/calendar-utils";

export function TimeSlotDropLayer({
    dateStr,
    activeMinutes = null,
}: {
    dateStr: string;
    activeMinutes?: number | null;
}) {
    const { setNodeRef } = useDroppable({ id: buildCalendarColumnDropId(dateStr) });

    return (
        <div
            ref={setNodeRef}
            className="absolute inset-0 z-30 pointer-events-none"
            style={{ height: DAY_GRID_HEIGHT }}
            aria-hidden="true"
        >
            {activeMinutes != null && <TimeSlotHighlight minutes={activeMinutes} />}
        </div>
    );
}

function TimeSlotHighlight({ minutes }: { minutes: number }) {
    return (
        <div className="absolute inset-x-0" style={{ top: minuteToPx(minutes), height: SLOT_PX }}>
            <div
                className="absolute inset-x-1.5 top-1/2 -translate-y-1/2 rounded-full border border-moonlit/50 bg-moonlit/10 shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-moonlit)_12%,transparent),0_0_18px_color-mix(in_srgb,var(--color-moonlit)_16%,transparent)]"
                style={{ height: Math.max(12, SLOT_PX - 8) }}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-moonlit/35 bg-panel/90 px-2 py-0.5 text-[10px] font-medium tracking-[0.08em] text-moonlit shadow-[0_8px_20px_rgba(0,0,0,0.22)]">
                {getDropMinutesLabel(minutes)}
            </span>
        </div>
    );
}

export function AllDayDropLane({
    dateStr,
    className = "",
    children,
    isActive = false,
    style,
}: {
    dateStr: string;
    className?: string;
    children?: ReactNode;
    isActive?: boolean;
    style?: CSSProperties;
}) {
    const { setNodeRef, isOver } = useDroppable({ id: buildCalendarAllDayDropId(dateStr) });
    const isHighlighted = isOver || isActive;

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`
                relative rounded-2xl transition-[background-color,border-color,box-shadow] duration-150
                ${
                    isHighlighted
                        ? "bg-moonlit/10 ring-1 ring-moonlit/35 shadow-[0_0_18px_color-mix(in_srgb,var(--color-moonlit)_12%,transparent)]"
                        : ""
                }
                ${className}
            `}
        >
            {children}
            {isHighlighted && (
                <span className="pointer-events-none absolute right-2 top-2 rounded-full border border-moonlit/30 bg-panel/90 px-2 py-0.5 text-[10px] font-medium tracking-[0.08em] text-moonlit">
                    All day
                </span>
            )}
        </div>
    );
}

export function TimedDropPreview({ preview }: { preview: CalendarDropPreview }) {
    if (preview.kind !== "timed" || preview.startMinutes == null || preview.endMinutes == null) {
        return null;
    }

    const top = minuteToPx(preview.startMinutes);
    const height = Math.max(minuteToPx(preview.endMinutes - preview.startMinutes), 36);

    return (
        <div
            className="pointer-events-none absolute inset-x-1 z-15 overflow-hidden rounded-2xl border border-moonlit/45 bg-moonlit/[0.08] shadow-[0_12px_30px_color-mix(in_srgb,var(--color-moonlit)_12%,transparent)]"
            style={{ top, height }}
            aria-hidden="true"
        >
            <div className="absolute inset-y-2 left-0 w-1 rounded-full bg-moonlit/60" />
            <div className="flex h-full flex-col justify-between px-4 py-3">
                <span className="text-[13px] font-semibold text-moonlit">Drop here</span>
                {preview.label ? (
                    <span className="text-[11px] font-medium tracking-[0.08em] text-moonlit/80 uppercase">
                        {preview.label}
                    </span>
                ) : null}
            </div>
        </div>
    );
}

export function AllDayDropPreview({ preview }: { preview: CalendarDropPreview }) {
    if (preview.kind !== "allday") {
        return null;
    }

    return (
        <div
            className="pointer-events-none inline-flex items-center rounded-full border border-moonlit/40 bg-moonlit/[0.08] px-3 py-1.5 text-[12px] font-medium text-moonlit shadow-[0_8px_24px_color-mix(in_srgb,var(--color-moonlit)_8%,transparent)]"
            aria-hidden="true"
        >
            Drop as all-day
        </div>
    );
}
