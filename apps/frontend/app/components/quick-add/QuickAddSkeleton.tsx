import { CalendarHeart, CheckSquare, Flame, Inbox, MessageSquare, Plus } from "lucide-react";
import { Skeleton } from "../primitives/Skeleton";
import { Composer, TILE, type ComposerProps } from "../shared/Composer";
import type { QuickAddTab } from "./QuickAddSurface";

const noop = () => {};

const LOOKS: Record<QuickAddTab, Pick<ComposerProps, "title" | "icon" | "tone" | "subtitle" | "submit">> = {
    task: {
        title: "Add task",
        icon: CheckSquare,
        subtitle: "Lands in Capture unless you pick a list",
        submit: { submitLabel: "Add task", icon: Plus, onSubmit: noop, disabled: true },
    },
    capture: {
        title: "Add a thought",
        icon: MessageSquare,
        subtitle: "Get it out of your head.",
        submit: { submitLabel: "Capture", icon: Inbox, onSubmit: noop, disabled: true },
    },
    habit: {
        title: "New routine",
        icon: Flame,
        tone: "habits",
        subtitle: "Every day",
        submit: { submitLabel: "Create routine", icon: Flame, tone: "habits", onSubmit: noop, disabled: true },
    },
    event: {
        title: "Add event",
        icon: CalendarHeart,
        tone: "schedule",
        subtitle: "Yearly personal event",
        submit: { submitLabel: "Add event", icon: CalendarHeart, tone: "schedule", onSubmit: noop, disabled: true },
    },
};

export function QuickAddSkeleton({
    open,
    onOpenChange,
    initialTab = "task",
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialTab?: QuickAddTab;
}) {
    return (
        <Composer
            {...LOOKS[initialTab]}
            open={open}
            closeLabel={initialTab === "capture" ? "Done" : undefined}
            switcher={
                <div className={`grid grid-cols-4 gap-0.5 p-0.5 ${TILE}`}>
                    {Object.keys(LOOKS).map((tab) => (
                        <Skeleton key={tab} className="h-10" />
                    ))}
                </div>
            }
            isDirty={false}
            onClose={() => onOpenChange(false)}
        >
            <div role="status" aria-label="Loading quick add" className="space-y-5">
                {initialTab === "capture" ? (
                    <Skeleton className="h-36 rounded-2xl" />
                ) : (
                    <>
                        <div className="border-b border-wash/[0.06] pb-3">
                            <Skeleton className="h-8 w-3/5 rounded-lg" />
                        </div>
                        <Skeleton className="h-[60px] rounded-2xl" />
                        <Skeleton className="h-11 rounded-2xl" />
                    </>
                )}
            </div>
        </Composer>
    );
}
