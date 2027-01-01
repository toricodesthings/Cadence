import { useId, useState, type ComponentType, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { HABIT_WEEKDAYS } from "@cadence/contracts/constants";
import { cn } from "../../lib/utils";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { Button } from "../primitives/Button";
import { Switch, Tip } from "../primitives";
import { Dialog, DialogCloseButton, DialogContent, DialogDescription, DialogTitle } from "../primitives/Dialog";
import * as AlertDialog from "../primitives/AlertDialog";
import { Reveal } from "./Reveal";
import { UtilitySheet } from "./UtilitySheet";

const BAND = "shrink-0 overflow-y-auto [scrollbar-gutter:stable_both-edges]";
export const TILE = "rounded-2xl border border-wash/[0.06] bg-wash/[0.03]";

type ComposerIcon = ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>;
export type ComposerTone = "primary" | "schedule" | "habits";
const TONE_VAR: Record<ComposerTone, string> = {
    primary: "var(--accent-primary)",
    schedule: "var(--accent-nav-schedule)",
    habits: "var(--accent-nav-habits)",
};
const SUBMIT_TONE: Record<ComposerTone, string> = {
    primary: "bg-accent-primary/18 text-accent-primary hover:bg-accent-primary/26",
    schedule: "bg-accent-nav-schedule/18 text-accent-nav-schedule hover:bg-accent-nav-schedule/26",
    habits: "bg-accent-nav-habits/18 text-accent-nav-habits hover:bg-accent-nav-habits/26",
};

export interface ComposerProps {
    open: boolean;
    title: string;
    icon?: ComposerIcon;
    tone?: ComposerTone;
    subtitle?: ReactNode;
    band?: ReactNode;
    switcher?: ReactNode;
    submit: ComposerSubmitProps;
    actions?: ReactNode;
    closeLabel?: string;
    isDirty: boolean;
    discardTitle?: string;
    discardDescription?: string;
    onClose: () => void;
    inline?: boolean;
    children: ReactNode;
}

export type ComposerDraft = Pick<
    ComposerProps,
    | "title"
    | "icon"
    | "tone"
    | "subtitle"
    | "band"
    | "switcher"
    | "submit"
    | "actions"
    | "closeLabel"
    | "isDirty"
    | "discardTitle"
    | "discardDescription"
    | "children"
> & {
    reset: () => void;
};

function switcherBand(switcher: ReactNode, band: ReactNode) {
    return (
        (switcher || band) && (
            <>
                {switcher}
                {band ? <div className={switcher ? "mt-3" : ""}>{band}</div> : null}
            </>
        )
    );
}

function composerHeader({
    inline,
    icon: Icon,
    title,
    subtitle,
}: {
    inline: boolean;
    icon: ComposerIcon | undefined;
    title: string;
    subtitle: ReactNode;
}) {
    const Title = inline ? "h2" : DialogTitle;
    const Description = inline ? "p" : DialogDescription;
    return (
        <div
            className={`${BAND} flex items-start justify-between gap-4 border-b border-wash/[0.06] px-5 pb-4 pt-5 text-left sm:px-6 sm:pb-5 sm:pt-6`}
        >
            <div className="min-w-0 space-y-1.5">
                <Title className="flex items-center gap-2.5 font-display text-xl tracking-tight text-twilight-text">
                    {Icon ? <Icon size={20} className="dialog-glow-icon shrink-0" aria-hidden /> : null}
                    {title}
                </Title>
                <Description className="text-sm text-twilight-text-soft">{subtitle}</Description>
            </div>
            {inline ? null : <DialogCloseButton className="-mt-2" />}
        </div>
    );
}

function DiscardDraftDialog({
    open,
    onOpenChange,
    title,
    description,
    onDiscard,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    onDiscard: () => void;
}) {
    return (
        <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
            <AlertDialog.Content>
                <AlertDialog.Header>
                    <AlertDialog.Title>{title}</AlertDialog.Title>
                    <AlertDialog.Description>{description}</AlertDialog.Description>
                </AlertDialog.Header>
                <AlertDialog.Footer>
                    <AlertDialog.Cancel asChild>
                        <Button variant="secondary" className="border-wash/10 bg-wash/5">
                            Keep editing
                        </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                        <Button variant="danger" onClick={onDiscard}>
                            Discard draft
                        </Button>
                    </AlertDialog.Action>
                </AlertDialog.Footer>
            </AlertDialog.Content>
        </AlertDialog.Root>
    );
}

function useIsTouchSheet() {
    const { isCompact, isTouch } = useShellMode();
    return isCompact && isTouch;
}

function composerBand(content: ReactNode) {
    return content ? <div className={`${BAND} border-b border-wash/[0.06] px-5 py-4 sm:px-6`}>{content}</div> : null;
}

function sheetCenter(switcher: ReactNode) {
    return switcher ? <div className="[&_svg]:hidden">{switcher}</div> : undefined;
}

export function Composer({
    open,
    title,
    icon,
    tone = "primary",
    subtitle,
    band,
    switcher,
    submit,
    actions,
    closeLabel = "Cancel",
    isDirty,
    discardTitle = "Discard this draft?",
    discardDescription = "This closes the composer and loses what you've typed.",
    onClose,
    inline = false,
    children,
}: ComposerProps) {
    const isTouchSheet = useIsTouchSheet();
    const [discardOpen, setDiscardOpen] = useState(false);
    const requestClose = () => (isDirty ? setDiscardOpen(true) : onClose());

    const bandNode = composerBand(switcherBand(switcher, band));
    const sheetBand = composerBand(band);
    const body = (
        <div className="min-h-0 flex-auto overflow-y-auto [scrollbar-gutter:stable_both-edges] px-5 py-4 sm:px-6 sm:py-5">
            <div className="space-y-5">{children}</div>
        </div>
    );
    const actionsNode = actions ? <div className="mr-auto flex min-w-0 items-center gap-1">{actions}</div> : null;
    const footerNode = (
        <div className={`${BAND} flex items-center justify-end gap-2 border-t border-wash/[0.06] px-5 py-4 sm:px-6`}>
            {actionsNode}
            <Button variant="ghost" size="md" onClick={requestClose}>
                {closeLabel}
            </Button>
            <ComposerSubmit {...submit} />
        </div>
    );
    const sheetFooter = actionsNode ? (
        <div className={`${BAND} flex items-center border-t border-wash/[0.06] px-5 py-3`}>{actionsNode}</div>
    ) : undefined;

    const toneStyle = { "--glow-tone": TONE_VAR[tone] } as React.CSSProperties;
    const frame = (
        <>
            {composerHeader({ inline, icon, title, subtitle })}
            {bandNode}
            {body}
            {footerNode}
        </>
    );

    return (
        <>
            {inline ? (
                <section
                    aria-label={title}
                    style={toneStyle}
                    className="surface-dialog dialog-glow relative flex max-h-[90dvh] flex-col overflow-hidden rounded-[30px]"
                >
                    {frame}
                </section>
            ) : isTouchSheet ? (
                <UtilitySheet
                    title={title}
                    subtitle={subtitle}
                    open={open}
                    onClose={requestClose}
                    center={sheetCenter(switcher)}
                    band={sheetBand}
                    footer={sheetFooter}
                    confirm={{ label: submit.submitLabel, onConfirm: submit.onSubmit, disabled: submit.disabled }}
                    scrollable={false}
                    flush
                    fit
                >
                    {body}
                </UtilitySheet>
            ) : (
                <Dialog
                    open={open}
                    onOpenChange={(next) => {
                        if (!next) requestClose();
                    }}
                >
                    <DialogContent
                        size="wide"
                        style={toneStyle}
                        className="dialog-glow flex flex-col gap-0 overflow-hidden rounded-[calc(30px*var(--squircle-fit,1))] p-0"
                        hideCloseButton
                    >
                        {frame}
                    </DialogContent>
                </Dialog>
            )}

            <DiscardDraftDialog
                open={discardOpen}
                onOpenChange={setDiscardOpen}
                title={discardTitle}
                description={discardDescription}
                onDiscard={() => {
                    setDiscardOpen(false);
                    onClose();
                }}
            />
        </>
    );
}

export interface ComposerSubmitProps {
    onSubmit: () => void;
    submitLabel: string;
    icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
    disabled?: boolean;
    tone?: ComposerTone;
}

function ComposerSubmit({ onSubmit, submitLabel, icon: Icon, disabled, tone = "primary" }: ComposerSubmitProps) {
    return (
        <Button
            variant="subtle"
            size="md"
            onClick={onSubmit}
            disabled={disabled}
            className={`${SUBMIT_TONE[tone]} disabled:opacity-40`}
        >
            <Icon size={14} aria-hidden />
            {submitLabel}
        </Button>
    );
}

export function ComposerTitle({
    leading,
    inputRef,
    ...input
}: React.InputHTMLAttributes<HTMLInputElement> & { leading?: ReactNode; inputRef?: React.Ref<HTMLInputElement> }) {
    return (
        <div
            data-focus-container
            className="flex items-center gap-3 border-b border-wash/[0.06] transition-colors focus-within:border-accent-primary/50"
        >
            {leading ? <div className="shrink-0 py-2">{leading}</div> : null}
            <input
                ref={inputRef}
                data-initial-focus
                {...input}
                className={`min-w-0 flex-1 rounded-lg bg-transparent font-display text-xl text-twilight-text placeholder:text-twilight-text-muted/60 ${leading ? "py-3" : "pb-3"}`}
            />
        </div>
    );
}

export interface ComposerTabOption<T extends string> {
    id: T;
    label: string;
    icon?: ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
    activeClassName?: string;
}

export function ComposerTabs<T extends string>({
    options,
    value,
    onChange,
    ariaLabel,
    role = "radiogroup",
}: {
    options: ReadonlyArray<ComposerTabOption<T>>;
    value: T;
    onChange: (value: T) => void;
    ariaLabel: string;
    role?: "radiogroup" | "tablist";
}) {
    const itemRole = role === "tablist" ? "tab" : "radio";
    return (
        <div
            role={role}
            aria-label={ariaLabel}
            className={`@container grid ${options.length >= 4 ? "gap-0.5 p-0.5" : "gap-1.5 p-1"} ${TILE}`}
            style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        >
            {options.map((option) => {
                const active = option.id === value;
                const Icon = option.icon;
                return (
                    <button
                        key={option.id}
                        type="button"
                        role={itemRole}
                        aria-selected={itemRole === "tab" ? active : undefined}
                        aria-checked={itemRole === "radio" ? active : undefined}
                        // Keeps the keyboard up: a blur would move the sheet from under the tap.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => onChange(option.id)}
                        className={cn(
                            "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl font-medium transition-colors",
                            options.length >= 4 ? "px-0 text-xs @sm:px-1.5 @sm:text-[13px]" : "px-2 text-sm",
                            active
                                ? (option.activeClassName ?? "bg-accent-primary/15 text-accent-primary")
                                : "text-twilight-text-soft hover:bg-wash/[0.05] hover:text-twilight-text",
                        )}
                    >
                        {Icon ? <Icon size={15} aria-hidden /> : null}
                        <span className="truncate">{option.label}</span>
                    </button>
                );
            })}
        </div>
    );
}

export type WeekdayCode = (typeof HABIT_WEEKDAYS)[number];
export const WEEKDAY_ORDER: WeekdayCode[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const WEEKDAY_LABELS: Record<WeekdayCode, { short: string; long: string }> = {
    MO: { short: "Mon", long: "Monday" },
    TU: { short: "Tue", long: "Tuesday" },
    WE: { short: "Wed", long: "Wednesday" },
    TH: { short: "Thu", long: "Thursday" },
    FR: { short: "Fri", long: "Friday" },
    SA: { short: "Sat", long: "Saturday" },
    SU: { short: "Sun", long: "Sunday" },
};

export function WeekdayPicker({ value, onChange }: { value: WeekdayCode[]; onChange: (days: WeekdayCode[]) => void }) {
    return (
        <div role="group" aria-label="Select days of the week" className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {WEEKDAY_ORDER.map((day) => {
                const active = value.includes(day);
                return (
                    <Tip key={day} label={WEEKDAY_LABELS[day].long} side="top">
                        <button
                            type="button"
                            aria-label={WEEKDAY_LABELS[day].long}
                            aria-pressed={active}
                            onClick={() => {
                                if (active && value.length === 1) return;
                                onChange(active ? value.filter((item) => item !== day) : [...value, day]);
                            }}
                            className={`flex min-h-11 w-full cursor-pointer select-none touch-manipulation items-center justify-center rounded-xl border text-xs font-semibold transition-colors duration-200 ${
                                active
                                    ? "border-accent-primary/30 bg-accent-primary/15 text-accent-primary"
                                    : "border-wash/[0.06] bg-wash/[0.02] text-twilight-text-soft hover:bg-wash/[0.05] hover:text-twilight-text"
                            }`}
                        >
                            {WEEKDAY_LABELS[day].short}
                        </button>
                    </Tip>
                );
            })}
        </div>
    );
}

export function ComposerToggle({
    icon: Icon,
    iconClassName = "text-accent-primary",
    label,
    description,
    checked,
    onCheckedChange,
    ariaLabel,
    children,
}: {
    icon?: ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>;
    iconClassName?: string;
    label: string;
    description: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    ariaLabel: string;
    children?: ReactNode;
}) {
    return (
        <div className={`${TILE} px-4 py-3`}>
            <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-2.5">
                    {Icon ? <Icon size={15} className={`shrink-0 ${iconClassName}`} aria-hidden /> : null}
                    <div className="space-y-0.5">
                        <p className="text-sm font-medium text-twilight-text">{label}</p>
                        <p className="text-xs text-twilight-text-soft">{description}</p>
                    </div>
                </div>
                <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={ariaLabel} />
            </div>
            {children ? <div className="mt-3 border-t border-wash/[0.05] pt-3">{children}</div> : null}
        </div>
    );
}

export function ComposerRows({ children }: { children: ReactNode }) {
    return <div className={`${TILE} divide-y divide-white/[0.05]`}>{children}</div>;
}

export function ComposerRow({
    icon: Icon,
    label,
    children,
    detail,
}: {
    icon?: ComposerIcon;
    label: string;
    children: ReactNode;
    detail?: ReactNode;
}) {
    return (
        <div className="px-4 py-2">
            <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="flex shrink-0 items-center gap-2.5 text-sm text-twilight-text">
                    {Icon ? <Icon size={15} className="shrink-0 text-moonlit" aria-hidden /> : null}
                    {label}
                </span>
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">{children}</div>
            </div>
            {detail ? <div className="pb-1 pt-2">{detail}</div> : null}
        </div>
    );
}

export const ROW_PILL =
    "w-auto! shrink-0 whitespace-nowrap min-h-10 rounded-full! px-3.5 [&>svg]:hidden [&>span>svg]:hidden";

export function ComposerMore({ summary, children }: { summary?: string | null; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    const id = useId();
    return (
        <div className={TILE}>
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-controls={id}
                className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-2xl px-4 text-left text-sm transition-colors hover:text-twilight-text ${open ? "text-twilight-text" : "text-twilight-text-soft"}`}
            >
                <SlidersHorizontal size={15} className="shrink-0 text-accent-primary" aria-hidden="true" />
                <span className="flex-1">More options</span>
                {summary && !open ? <span className="truncate text-xs text-twilight-text-muted">{summary}</span> : null}
                <ChevronDown
                    size={15}
                    className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                    aria-hidden="true"
                />
            </button>
            <Reveal open={open} id={id}>
                <div className="space-y-4 border-t border-wash/[0.05] px-4 pb-4 pt-4">{children}</div>
            </Reveal>
        </div>
    );
}

export const COMPOSER_FIELD =
    "w-full rounded-xl border border-wash/[0.06] bg-wash/[0.03] px-3 py-2.5 text-sm text-twilight-text placeholder:text-twilight-text-muted/60";
