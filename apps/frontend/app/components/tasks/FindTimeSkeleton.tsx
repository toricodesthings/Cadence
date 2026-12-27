import { useTask } from "../../hooks/tasks/use-tasks";
import { useFindTimeStore } from "../../stores/find-time-store";
import { Button } from "../primitives/Button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../primitives/Dialog";
import { Skeleton } from "../primitives/Skeleton";

const DAYS = Array.from({ length: 9 }, (_, i) => i);

export function ProposalSkeleton() {
    return (
        <>
            <span className="sr-only">Looking for a time</span>
            <Skeleton className="h-5 w-3/5 rounded-lg" />
            <Skeleton className="h-6 rounded-full" />
            <Skeleton className="h-3 rounded" />
        </>
    );
}

export function FindTimeSkeleton() {
    const request = useFindTimeStore((s) => s.request);
    const close = useFindTimeStore((s) => s.close);
    const task = useTask(request?.taskId);
    return (
        <Dialog open={!!request} onOpenChange={(open) => !open && close()}>
            {request && task ? (
                <DialogContent size="md" aria-describedby={undefined}>
                    <DialogHeader>
                        <DialogTitle>Find a time</DialogTitle>
                        <p className="truncate text-sm text-twilight-text-soft">{task.title}</p>
                    </DialogHeader>
                    <div className="-mx-1 flex gap-1.5 overflow-hidden px-1 pb-1">
                        {DAYS.map((day) => (
                            <Skeleton key={day} className="size-11 shrink-0 rounded-2xl" />
                        ))}
                    </div>
                    <div role="status" className="flex min-h-[5.5rem] flex-col gap-2">
                        <ProposalSkeleton />
                    </div>
                    <DialogFooter>
                        <Button variant="ghost" size="md" onClick={close}>
                            Cancel
                        </Button>
                        <Button variant="secondary" size="md" disabled>
                            Another time
                        </Button>
                        <Button variant="cardPrimary" size="md" disabled>
                            Place here
                        </Button>
                    </DialogFooter>
                </DialogContent>
            ) : null}
        </Dialog>
    );
}
