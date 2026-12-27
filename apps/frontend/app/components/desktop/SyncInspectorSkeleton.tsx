import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../primitives/Dialog";
import { Skeleton } from "../primitives/Skeleton";

export function SyncInspectorSkeleton({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent size="wide" className="p-0">
                <div className="border-b border-twilight-border px-6 py-5">
                    <DialogTitle className="font-display text-2xl text-twilight-text">Sync Inspector</DialogTitle>
                    <DialogDescription className="mt-2 text-sm text-twilight-text-muted">
                        Inspect the current desktop sync state, queued offline changes, and pending updates.
                    </DialogDescription>
                </div>
                <div role="status" aria-label="Loading sync state" className="grid grid-cols-2 gap-4 px-6 py-6">
                    <Skeleton className="h-[86px] rounded-2xl" />
                    <Skeleton className="h-[86px] rounded-2xl" />
                    <Skeleton className="col-span-2 h-[150px] rounded-2xl" />
                    <Skeleton className="col-span-2 h-[86px] rounded-2xl" />
                </div>
                <div className="flex justify-end border-t border-twilight-border px-6 py-4">
                    <Skeleton className="h-[38px] w-24" />
                </div>
            </DialogContent>
        </Dialog>
    );
}
