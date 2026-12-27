import type { ReactNode } from "react";
import { lazyWarm } from "../shared/lazy-named";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { Skeleton, SkeletonLines } from "../primitives/Skeleton";

const ROWS = [
    ["44%", "78%"],
    ["36%", "64%"],
    ["52%", "70%"],
    ["40%", "58%"],
];

function ProfileSkeleton() {
    return (
        <div className="overflow-hidden rounded-2xl border border-twilight-border">
            <Skeleton className="h-32 rounded-none" />
            <div className="relative px-6 pb-6 pt-14">
                <Skeleton className="absolute -top-10 left-6 size-20 rounded-full border border-twilight-border" />
                <Skeleton className="h-7 w-40 rounded-lg" />
                <div className="mt-8 flex flex-col gap-4 rounded-xl border border-twilight-border bg-scrim/20 p-4">
                    {["20%", "16%", "44%", "36%", "18%"].map((width) => (
                        <div key={width} className="flex h-[44px] items-center">
                            <SkeletonLines primary={width} secondary="14%" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

function RowsSkeleton({ from }: { from: number }) {
    return (
        <div className="flex flex-col gap-6">
            <Skeleton className="h-3 w-28 rounded" />
            {ROWS.slice(from, from + 2).map(([title, detail]) => (
                <div
                    key={title}
                    className="flex items-center gap-4 rounded-[1.4rem] border border-wash/[0.04] bg-wash/[0.02] p-4"
                >
                    <SkeletonLines primary={title} secondary={detail} />
                    <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
                </div>
            ))}
        </div>
    );
}

function CardsSkeleton() {
    return (
        <div className="flex flex-col gap-6">
            <Skeleton className="h-3 w-28 rounded" />
            <div className="grid grid-cols-3 gap-3">
                {["a", "b", "c"].map((id) => (
                    <Skeleton key={id} className="h-40 rounded-2xl" />
                ))}
            </div>
        </div>
    );
}

const FIRST_SECTION: Partial<Record<string, () => ReactNode>> = {
    account: ProfileSkeleton,
    appearance: CardsSkeleton,
};

function SettingsTabSkeleton({ activeTab }: { activeTab: string }) {
    const { isCompact, isTouch } = useShellMode();
    const First = FIRST_SECTION[activeTab];
    return (
        <div role="status" aria-label="Loading settings" className="flex flex-col gap-10">
            {isCompact && isTouch ? null : <Skeleton className="mb-2 h-8 w-48 rounded-xl" />}
            {First ? <First /> : <RowsSkeleton from={0} />}
            <RowsSkeleton from={2} />
        </div>
    );
}

export const LazySettingsContent = lazyWarm(() => import("./SettingsContent"), "SettingsContent", SettingsTabSkeleton);
