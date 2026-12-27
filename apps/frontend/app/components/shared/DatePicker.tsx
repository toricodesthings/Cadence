import { lazyWarm } from "./lazy-named";
import { MonthCalendarSkeleton } from "./calendar-skeletons";
import * as React from "react";
import { Calendar } from "lucide-react";
import * as Popover from "../primitives/Popover";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import type { LocalDate } from "@cadence/domain/time";
import { formatShortDateLabel } from "../../lib/utils/date-format";
import { today } from "../../lib/utils/user-zone";

const MonthCalendar = lazyWarm(() => import("./MonthCalendar"), "MonthCalendar", MonthCalendarSkeleton);

interface DatePickerProps {
    value: LocalDate | null;
    onChange: (date: LocalDate | null) => void;
    label: string;
    clearLabel?: string;
    yearNav?: boolean;
    disabled?: boolean;
    placeholder?: string;
    className?: string;
    children?: React.ReactElement;
}

export function DatePicker(props: DatePickerProps) {
    return useShellMode().isTouch ? <NativeDateField {...props} /> : <DesktopDatePicker {...props} />;
}

function DateFieldButton({
    value,
    label,
    placeholder = "Pick a date",
    className,
    ...rest
}: Pick<DatePickerProps, "value" | "placeholder" | "className"> & { label?: string } & Omit<
        React.ComponentProps<"button">,
        "value"
    >) {
    return (
        <button
            type="button"
            aria-label={label}
            {...rest}
            className={`flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-wash/[0.06] bg-wash/[0.03] px-3 py-2 text-left text-sm transition-colors hover:border-wash/[0.10] hover:bg-wash/[0.05] disabled:cursor-not-allowed disabled:opacity-30 ${className ?? ""}`}
        >
            <Calendar size={15} className="shrink-0 text-moonlit" aria-hidden="true" />
            <span className={value ? "truncate font-medium text-twilight-text" : "truncate text-twilight-text-muted"}>
                {value ? formatShortDateLabel(value, { year: value.slice(0, 4) !== today().slice(0, 4) }) : placeholder}
            </span>
        </button>
    );
}

function NativeDateField({
    value,
    onChange,
    label,
    clearLabel,
    disabled,
    placeholder,
    className,
    children,
}: DatePickerProps) {
    const input = () => (
        <input
            type="date"
            value={value ?? ""}
            disabled={disabled}
            aria-label={label}
            onChange={(e) => {
                if (e.target.value || clearLabel) onChange(e.target.value || null);
            }}
            className="absolute inset-0 min-w-0 cursor-pointer opacity-0"
        />
    );
    const trigger = children ?? (
        <DateFieldButton value={value} placeholder={placeholder} disabled={disabled} className={className} />
    );
    return (
        <span className={`relative grid min-w-0 ${children ? (className ?? "") : "shrink-0"}`}>
            {React.cloneElement(trigger, { tabIndex: -1, "aria-hidden": true } as object)}
            {input()}
        </span>
    );
}

function DesktopDatePicker({
    value,
    onChange,
    label,
    clearLabel,
    yearNav,
    disabled,
    placeholder = "Pick a date",
    className,
    children,
}: DatePickerProps) {
    const [open, setOpen] = React.useState(false);
    const [viewDay, setViewDay] = React.useState<LocalDate>(() => value || today());

    const onOpenChange = (next: boolean) => {
        if (next) setViewDay(value || today());
        setOpen(next);
    };
    const pick = (date: LocalDate | null) => {
        onChange(date);
        setOpen(false);
    };

    return (
        <Popover.Root open={open} onOpenChange={onOpenChange}>
            <Popover.Trigger asChild disabled={disabled}>
                {children ?? (
                    <DateFieldButton value={value} label={label} placeholder={placeholder} className={className} />
                )}
            </Popover.Trigger>
            <Popover.Content
                side="bottom"
                align="start"
                role="dialog"
                aria-label={label}
                className="w-[18rem] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overflow-x-hidden overscroll-contain p-0"
            >
                <MonthCalendar
                    viewDay={viewDay}
                    onViewDayChange={setViewDay}
                    selectedDate={value ?? ""}
                    onSelectDate={pick}
                    yearNav={yearNav}
                />
                {clearLabel && value ? (
                    <div className="border-t border-twilight-border/40 px-3 py-2">
                        <button
                            type="button"
                            onClick={() => pick(null)}
                            className="min-h-10 w-full cursor-pointer rounded-xl px-3 text-center text-[13px] text-twilight-text-muted transition-colors hover:bg-wash/[0.06] hover:text-twilight-text"
                        >
                            {clearLabel}
                        </button>
                    </div>
                ) : null}
            </Popover.Content>
        </Popover.Root>
    );
}
