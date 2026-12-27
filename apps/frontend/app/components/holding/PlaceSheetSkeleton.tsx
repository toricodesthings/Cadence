import type { Task } from "@cadence/contracts/task";
import { Skeleton } from "../primitives/Skeleton";
import { UtilitySheet } from "../shared/UtilitySheet";

const DAYS = Array.from({ length: 7 }, (_, i) => i);

export function PlaceSheetSkeleton({ open, task, onClose }: { open: boolean; task: Task | null; onClose: () => void }) {
    return (
        <UtilitySheet
            title={task ? `Place “${task.title}”` : "Pick a day"}
            open={open}
            onClose={onClose}
            band={
                <div className="shrink-0 space-y-3 border-b border-twilight-border px-4 py-3">
                    <div className="flex h-12 flex-col justify-center gap-2">
                        <Skeleton className="h-5 w-28 rounded-lg" />
                        <Skeleton className="h-3 w-52 rounded" />
                    </div>
                    <div className="grid grid-cols-7 gap-1 px-12">
                        {DAYS.map((day) => (
                            <Skeleton key={day} className="h-16 rounded-2xl" />
                        ))}
                    </div>
                </div>
            }
            footer={
                <div className="border-t border-twilight-border px-4 pb-4 pt-3">
                    <Skeleton className="h-12" />
                </div>
            }
        >
            <div role="status" aria-label="Loading days" className="space-y-2">
                <Skeleton className="h-3 w-24 rounded" />
                <Skeleton className="h-14 rounded-2xl" />
                <Skeleton className="h-14 rounded-2xl" />
            </div>
        </UtilitySheet>
    );
}
