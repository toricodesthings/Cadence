import type { GroupedNotifications } from "../../hooks/notifications/use-notification-center";
import { Skeleton, SkeletonLines } from "../primitives/Skeleton";

const ROWS = [
    ["46%", "72%"],
    ["58%", "50%"],
    ["38%", "64%"],
    ["52%", "44%"],
];

export function NotificationCenterSkeleton({ grouped }: { grouped: GroupedNotifications[] }) {
    const count = grouped.reduce((sum, { items }) => sum + items.length, 0);
    return (
        <div
            role="status"
            aria-label="Loading notifications"
            className="notification-center flex min-h-0 w-full flex-1 flex-col"
        >
            <div className="flex shrink-0 items-center gap-2 border-b border-twilight-border px-1 pb-3">
                <Skeleton className="h-11 flex-1" />
                <Skeleton className="h-11 w-32 shrink-0" />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-1 py-2">
                {count === 0 ? (
                    <div className="flex min-h-56 flex-col items-center justify-center gap-4 py-10">
                        <Skeleton className="size-14 rounded-2xl" />
                        <Skeleton className="h-5 w-48 rounded-lg" />
                        <Skeleton className="h-4 w-64 rounded-lg" />
                    </div>
                ) : null}
                {ROWS.slice(0, count).map(([title, body]) => (
                    <div key={title} className="rounded-2xl border border-twilight-border/60 px-4 pb-2 pt-4">
                        <div className="flex items-start gap-3">
                            <Skeleton className="mt-0.5 size-4 shrink-0 rounded" />
                            <SkeletonLines primary={title} secondary={body} />
                        </div>
                        <div className="mt-2 flex h-11 items-center">
                            <Skeleton className="h-3 w-16 rounded" />
                        </div>
                    </div>
                ))}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-twilight-border px-1 pt-2">
                <Skeleton className="h-11 w-40" />
                <Skeleton className="ml-auto h-11 w-56" />
            </div>
        </div>
    );
}
