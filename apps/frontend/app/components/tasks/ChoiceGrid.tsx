import { Minus, type LucideIcon } from "lucide-react";
import type { EffortLevel, TaskPriority } from "@cadence/contracts/task";
import { PRIORITY_CONFIG } from "../../lib/constants/priority";
import { Tip } from "../primitives";
import { EFFORT_OPTIONS, PRIORITY_OPTIONS } from "./task-choice-options";

type Choice<T> = { value: T; label: string; icon: LucideIcon; activeColor: string };

export const PRIORITY_CHOICES: Choice<TaskPriority>[] = PRIORITY_OPTIONS.map((o) => ({
    ...o,
    label: PRIORITY_CONFIG[o.value].label,
    activeColor: PRIORITY_CONFIG[o.value].color,
}));

export const EFFORT_CHOICES: Choice<EffortLevel>[] = [
    { value: null, label: "None", icon: Minus, activeColor: "text-twilight-text" },
    ...EFFORT_OPTIONS.map((o) => ({ ...o, label: `${o.label} effort`, activeColor: "text-accent-primary" })),
];

type ChoiceGridProps<T> = { title: string; choices: Choice<T>[]; current: T; onSelect: (value: T) => void };

export function ChoiceGrid<T>({ title, choices, current, onSelect }: ChoiceGridProps<T>) {
    return (
        <div className="flex w-full flex-col gap-2 p-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-twilight-text-muted/90">
                {title}
            </span>
            <div className={`grid w-full gap-1 ${choices.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
                {choices.map(({ value, label, icon: Icon, activeColor }) => {
                    const isActive = current === value;
                    return (
                        <Tip key={label} label={label} side="bottom">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onSelect(value);
                                }}
                                className={`group flex h-9 w-full cursor-pointer items-center justify-center rounded-lg border transition-[background-color,border-color] duration-200 ${
                                    isActive
                                        ? "border-accent-primary bg-accent-primary/10"
                                        : "border-twilight-border bg-white/[0.04] hover:border-twilight-text-muted/30"
                                }`}
                                aria-label={label}
                            >
                                <Icon
                                    size={16}
                                    aria-hidden="true"
                                    className={`transition-colors ${isActive ? activeColor : "text-twilight-text-muted group-hover:text-twilight-text"}`}
                                />
                            </button>
                        </Tip>
                    );
                })}
            </div>
        </div>
    );
}
