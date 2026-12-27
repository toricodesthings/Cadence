import React, { useState } from "react";
import { PickerSurface } from "../shared/PickerSurface";
import type { Instant, LocalDate } from "@cadence/domain/time";
import type { ScheduleUpdates } from "./QuickScheduleSurface";
import { lazyWarm } from "../shared/lazy-named";
import { QuickScheduleSkeleton } from "../shared/calendar-skeletons";

const QuickScheduleSurface = lazyWarm(
    () => import("./QuickScheduleSurface"),
    "QuickScheduleSurface",
    QuickScheduleSkeleton,
);

interface DeadlinePickerPopoverProps {
    children: React.ReactElement<React.HTMLAttributes<HTMLElement>>;
    dueDate: LocalDate | null;
    endDate?: LocalDate | null;
    scheduledStart: Instant | null;
    scheduledEnd?: Instant | null;
    recurrenceRule: string | null;
    onChange: (updates: ScheduleUpdates) => void;
    variant?: "schedule" | "moment";
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    returnFocus?: () => void;
}
export const DeadlinePickerPopover: React.FC<DeadlinePickerPopoverProps> = ({
    children,
    dueDate,
    endDate,
    scheduledStart,
    scheduledEnd,
    recurrenceRule,
    onChange,
    variant = "schedule",
    open: controlledOpen,
    onOpenChange,
    returnFocus,
}) => {
    const [ownOpen, setOwnOpen] = useState(false);
    const open = controlledOpen ?? ownOpen;
    const setOpen = (next: boolean) => {
        setOwnOpen(next);
        onOpenChange?.(next);
    };
    const moment = variant === "moment";
    const onCloseAutoFocus = returnFocus
        ? (event: Event) => {
              event.preventDefault();
              returnFocus();
          }
        : undefined;
    return (
        <PickerSurface
            trigger={children}
            title={moment ? "Remind me" : "Schedule task"}
            open={open}
            onOpenChange={setOpen}
            flush
            contentProps={{
                className:
                    "w-[320px] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain p-0",
                side: "bottom",
                align: "start",
                role: "dialog",
                "aria-label": moment ? "Reminder picker" : "Deadline picker",
                onCloseAutoFocus,
            }}
        >
            <QuickScheduleSurface
                dueDate={dueDate}
                endDate={endDate}
                scheduledStart={scheduledStart}
                scheduledEnd={scheduledEnd}
                recurrenceRule={recurrenceRule}
                isOpen={open}
                onChange={onChange}
                onRequestClose={() => setOpen(false)}
                variant={variant}
            />
        </PickerSurface>
    );
};
