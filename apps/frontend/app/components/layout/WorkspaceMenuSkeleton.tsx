import { Skeleton } from "../primitives/Skeleton";
import { UtilitySheet } from "../shared/UtilitySheet";
import { NAV_GROUP } from "./NavigationRow";

const GROUPS = [
    ["w-20", "w-14", "w-24"],
    ["w-32", "w-24", "w-28"],
    ["w-24", "w-16"],
];

export function WorkspaceMenuSkeleton({ open, onClose }: { open: boolean; onClose: () => void }) {
    return (
        <UtilitySheet title="Workspace" open={open} onClose={onClose}>
            <div role="status" aria-label="Loading workspace" className="space-y-5">
                {GROUPS.map((rows, i) => (
                    <div key={rows.join()} className="space-y-1.5">
                        {i === 1 ? (
                            <div className="flex h-11 items-center px-4">
                                <Skeleton className="h-3 w-12 rounded" />
                            </div>
                        ) : null}
                        <div className={NAV_GROUP}>
                            {rows.map((width) => (
                                <div key={width} className="flex min-h-12 items-center gap-3 px-3">
                                    <Skeleton className="size-5 shrink-0 rounded-full" />
                                    <Skeleton className={`h-4 rounded-lg ${width}`} />
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </UtilitySheet>
    );
}
