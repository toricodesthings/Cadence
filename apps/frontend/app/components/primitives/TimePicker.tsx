import { useOnChange } from "../../hooks/core/use-on-change";
import * as React from "react";
import * as Popover from "./Popover";
import { getDateFormatConfig } from "../../lib/utils/date-format";
import { useShellMode } from "../../hooks/ui/use-shell-mode";

interface TimePickerProps {
    value: string;
    onChange: (value: string) => void;
    icon?: React.ReactNode;
    className?: string;
    label?: string;
    disabled?: boolean;
    placeholder?: string;
    clearable?: boolean;
}

const SUGGESTIONS: string[] = Array.from({ length: 48 }, (_, i) => {
    const h = Math.floor(i / 2);
    const m = i % 2 === 0 ? "00" : "30";
    return `${String(h).padStart(2, "0")}:${m}`;
});

function formatTime(value: string, is24h: boolean): string {
    const [hs, ms] = value.split(":");
    const h = Number(hs);
    if (Number.isNaN(h) || ms === undefined) return value;
    if (is24h) return value;
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${ms} ${period}`;
}

function hourMinute(digits: string): [number, number] | null {
    let h: number;
    let m: number;
    if (digits.includes(":")) {
        const [hs, ms = ""] = digits.split(":");
        if (!hs) return null;
        h = Number(hs);
        m = ms === "" ? 0 : Number(ms);
    } else if (digits.length <= 2) {
        h = Number(digits);
        m = 0;
    } else if (digits.length <= 4) {
        h = Number(digits.slice(0, -2));
        m = Number(digits.slice(-2));
    } else {
        return null;
    }
    return Number.isNaN(h) || Number.isNaN(m) || m > 59 ? null : [h, m];
}

function afternoonOffset(current: string) {
    const curH = Number(current.split(":")[0]);
    return Number.isNaN(curH) || curH < 12 ? 0 : 12;
}

function to24Hour(h: number, period: "AM" | "PM" | null, current: string, is24h: boolean): number | null {
    if (period) return h < 1 || h > 12 ? null : (h % 12) + (period === "PM" ? 12 : 0);
    if (h > 23) return null;
    if (is24h || h < 1 || h > 12) return h;
    return (h % 12) + afternoonOffset(current);
}

function parseTimeInput(raw: string, current: string, is24h: boolean): string | null {
    const text = raw.trim().toLowerCase();
    if (!text) return null;

    const periodMatch = text.match(/([ap])\s*\.?\s*m?\.?\s*$/);
    const period = periodMatch ? (periodMatch[1] === "p" ? "PM" : "AM") : null;
    const core = periodMatch ? text.slice(0, periodMatch.index).trim() : text;
    const cleaned = core.replace(/[^\d:]/g, "");
    if (!cleaned) return null;

    const parts = hourMinute(cleaned);
    if (!parts) return null;
    const h = to24Hour(parts[0], period, current, is24h);
    return h === null ? null : `${String(h).padStart(2, "0")}:${String(parts[1]).padStart(2, "0")}`;
}

function nearestIndex(value: string, items: string[]): number {
    const toMin = (v: string) => {
        const [h, m] = v.split(":").map(Number);
        return h * 60 + m;
    };
    const target = toMin(value);
    let best = 0;
    let bestDiff = Infinity;
    items.forEach((item, i) => {
        const d = Math.abs(toMin(item) - target);
        if (d < bestDiff) {
            best = i;
            bestDiff = d;
        }
    });
    return best;
}

function stepHighlight(h: number, delta: 1 | -1, count: number) {
    if (h < 0) return delta > 0 ? 0 : count - 1;
    return (h + delta + count) % count;
}

export function TimePicker(props: TimePickerProps) {
    const { isTouch } = useShellMode();
    if (isTouch) return <NativeTimeField {...props} />;
    return <DesktopTimePicker {...props} />;
}

const FIELD_SHELL =
    "flex items-center gap-0.5 rounded-xl border border-wash/[0.06] bg-wash/[0.03] px-2 py-1 has-[:disabled]:opacity-40";

function NativeTimeField({ value, onChange, icon, className, label, disabled, clearable }: TimePickerProps) {
    return (
        <div className={`${FIELD_SHELL} ${className ?? ""}`}>
            {icon && <span className="mr-1 shrink-0">{icon}</span>}
            <input
                type="time"
                aria-label={label ?? "Time"}
                step={60}
                value={value}
                disabled={disabled}
                onChange={(e) => {
                    if (e.target.value || clearable) onChange(e.target.value);
                }}
                className="min-h-9 cursor-pointer bg-transparent px-1.5 py-1 text-sm text-twilight-text outline-none focus-visible:rounded-lg disabled:cursor-not-allowed"
            />
        </div>
    );
}

function DesktopTimePicker({
    value,
    onChange,
    icon,
    className,
    label,
    disabled,
    placeholder,
    clearable,
}: TimePickerProps) {
    const is24h = getDateFormatConfig().timeDisplay === "24h";
    const listId = React.useId();

    const [open, setOpen] = React.useState(false);
    const [text, setText] = React.useState(() => formatTime(value, is24h));
    const [highlight, setHighlight] = React.useState(-1);
    const listRef = React.useRef<HTMLDivElement | null>(null);
    const lastSentRef = React.useRef(value);

    React.useEffect(() => {
        lastSentRef.current = value;
    }, [value]);
    useOnChange(formatTime(value, is24h), () => setText(formatTime(value, is24h)));

    const items = React.useMemo(() => {
        if (!value || SUGGESTIONS.includes(value)) return SUGGESTIONS;
        const list = SUGGESTIONS.slice();
        const at = list.findIndex((v) => v > value);
        list.splice(at === -1 ? list.length : at, 0, value);
        return list;
    }, [value]);

    const commit = React.useCallback(
        (next: string) => {
            setText(formatTime(next, is24h));
            if (next !== lastSentRef.current) {
                lastSentRef.current = next;
                onChange(next);
            }
        },
        [is24h, onChange],
    );

    const commitTyped = React.useCallback(() => {
        const parsed = parseTimeInput(text, value, is24h);
        if (parsed) commit(parsed);
        else if (clearable && !text.trim()) commit("");
        else setText(formatTime(value, is24h));
    }, [text, value, is24h, commit, clearable]);

    const openList = React.useCallback(() => {
        const idx = items.indexOf(value);
        setHighlight(!value ? -1 : idx === -1 ? nearestIndex(value, items) : idx);
        setOpen(true);
    }, [items, value]);

    React.useEffect(() => {
        if (!open || highlight < 0 || !listRef.current) return;
        const el = listRef.current.children[highlight] as HTMLElement | undefined;
        el?.scrollIntoView({ block: "nearest" });
    }, [open, highlight]);

    const commitEnter = () => {
        if (open && highlight >= 0 && items[highlight]) commit(items[highlight]);
        else commitTyped();
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
                openList();
                return;
            }
            const delta = e.key === "ArrowDown" ? 1 : -1;
            setHighlight((h) => stepHighlight(h, delta, items.length));
        } else if (e.key === "Enter") {
            e.preventDefault();
            commitEnter();
            setOpen(false);
        } else if (e.key === "Escape") {
            setOpen(false);
            setText(formatTime(value, is24h));
        }
    };

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Anchor asChild>
                <div className={`${FIELD_SHELL} ${className ?? ""}`}>
                    {icon && <span className="mr-1 shrink-0">{icon}</span>}
                    <input
                        role="combobox"
                        aria-expanded={open}
                        aria-controls={listId}
                        aria-activedescendant={highlight >= 0 ? `${listId}-${highlight}` : undefined}
                        aria-autocomplete="none"
                        aria-label={label ?? "Time"}
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        inputMode="numeric"
                        value={text}
                        disabled={disabled}
                        placeholder={placeholder}
                        onChange={(e) => {
                            setText(e.target.value);
                            if (!open) openList();
                            setHighlight(-1);
                        }}
                        onFocus={(e) => {
                            e.target.select();
                        }}
                        onClick={() => {
                            if (!open) openList();
                        }}
                        onBlur={() => {
                            commitTyped();
                            setOpen(false);
                        }}
                        onKeyDown={onKeyDown}
                        className="min-h-9 w-[4.75rem] bg-transparent px-1.5 py-1 text-sm text-twilight-text outline-none placeholder:text-twilight-text-muted focus-visible:rounded-lg disabled:cursor-not-allowed"
                    />
                </div>
            </Popover.Anchor>
            <Popover.Content
                align="start"
                sideOffset={4}
                className="w-36 select-none p-1"
                onOpenAutoFocus={(e) => e.preventDefault()}
                onCloseAutoFocus={(e) => e.preventDefault()}
            >
                <div
                    id={listId}
                    role="listbox"
                    aria-label="Suggested times"
                    ref={listRef}
                    data-sheet-no-drag
                    className="max-h-64 overflow-y-auto overscroll-contain"
                >
                    {items.map((item, i) => {
                        const isCurrent = item === value;
                        const isHighlighted = i === highlight;
                        return (
                            <div
                                key={item}
                                id={`${listId}-${i}`}
                                role="option"
                                aria-selected={isCurrent}
                                tabIndex={-1}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    commit(item);
                                    setOpen(false);
                                }}
                                onMouseEnter={() => setHighlight(i)}
                                className={`cursor-pointer rounded-lg px-3 py-2.5 text-sm ${
                                    isHighlighted ? "bg-wash/[0.08]" : ""
                                } ${isCurrent ? "font-medium text-accent-primary" : "text-twilight-text"}`}
                            >
                                {formatTime(item, is24h)}
                            </div>
                        );
                    })}
                </div>
            </Popover.Content>
        </Popover.Root>
    );
}
