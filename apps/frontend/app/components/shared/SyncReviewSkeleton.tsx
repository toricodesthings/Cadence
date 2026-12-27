import { useMutationOutbox } from "../../lib/api/mutation-outbox";
import { Button } from "../primitives/Button";
import { Skeleton, SkeletonLines } from "../primitives/Skeleton";
import { UtilitySheet } from "./UtilitySheet";

export function SyncReviewSkeleton({ open, onClose }: { open: boolean; onClose: () => void }) {
    const outbox = useMutationOutbox();
    return (
        <UtilitySheet
            title="Changes that didn't sync"
            subtitle="They stay on this device until you retry or discard them."
            open={open}
            onClose={onClose}
            fit
            footer={
                <div className="flex justify-end px-4 py-3">
                    <Button size="md" onClick={outbox.retryFailed}>
                        Retry all
                    </Button>
                </div>
            }
        >
            <div role="status" aria-label="Loading changes" className="flex flex-col gap-2 py-2">
                {outbox.failed.map((entry) => (
                    <div
                        key={entry.id}
                        className="flex items-center gap-3 rounded-2xl bg-twilight-surface/60 px-4 py-3"
                    >
                        <SkeletonLines primary="55%" secondary="35%" />
                        <Skeleton className="h-9 w-32 shrink-0" />
                    </div>
                ))}
            </div>
        </UtilitySheet>
    );
}
