import { Skeleton } from "../primitives/Skeleton";

const DAYS = Array.from({ length: 42 }, (_, i) => i);

export function MonthCalendarSkeleton() {
    return (
        <div role="status" aria-label="Loading calendar">
            <div className="flex h-15 items-center justify-between px-3 pb-1 pt-3">
                <Skeleton className="h-4 w-24 rounded" />
                <Skeleton className="h-4 w-12 rounded" />
            </div>
            <div className="px-3 pb-3">
                <Skeleton className="mb-1 h-[27px] rounded-lg" />
                <div className="grid grid-cols-7 gap-0.5">
                    {DAYS.map((day) => (
                        <Skeleton key={day} className="aspect-square w-full max-w-8 rounded-lg" />
                    ))}
                </div>
            </div>
        </div>
    );
}

export function QuickScheduleSkeleton({ variant = "schedule" }: { variant?: "schedule" | "moment" }) {
    return (
        <div className="overflow-hidden">
            {variant === "schedule" ? (
                <div className="flex gap-1 border-b border-twilight-border/40 px-3 py-2">
                    <Skeleton className="h-8 flex-1" />
                    <Skeleton className="h-8 flex-1" />
                </div>
            ) : null}
            <div className="flex justify-center gap-1 px-3 pb-1 pt-3">
                {["today", "tomorrow", "week", "none"].map((id) => (
                    <Skeleton key={id} className="size-10" />
                ))}
            </div>
            <MonthCalendarSkeleton />
            <div className="space-y-2 border-t border-twilight-border/40 px-3 pb-3 pt-2">
                {variant === "schedule" ? <Skeleton className="h-4 w-20 rounded" /> : null}
                <Skeleton className="h-10" />
                <Skeleton className="h-[30px]" />
            </div>
        </div>
    );
}
