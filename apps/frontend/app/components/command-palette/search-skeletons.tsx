import { Dialog, DialogCloseButton, DialogContent, DialogTitle } from "../primitives/Dialog";
import { Skeleton, SkeletonLines } from "../primitives/Skeleton";
import { FullPanel } from "../primitives/FullPanel";

type SearchProps = { open: boolean; onOpenChange: (open: boolean) => void };

const PAGES = [
    ["18%", "34%"],
    ["12%", "28%"],
    ["20%", "30%"],
    ["18%", "24%"],
    ["14%", "36%"],
];

function ResultsSkeleton({ rowClass, iconClass }: { rowClass: string; iconClass: string }) {
    return (
        <div role="status" aria-label="Loading search">
            <div className="px-3 pb-2 pt-4">
                <Skeleton className="h-4 w-12 rounded" />
            </div>
            {PAGES.map(([title, detail]) => (
                <div key={detail} className={`flex items-center px-3 py-2.5 ${rowClass}`}>
                    <Skeleton className={`shrink-0 ${iconClass}`} />
                    <SkeletonLines primary={title} secondary={detail} />
                </div>
            ))}
        </div>
    );
}

const focusOnMount = (element: HTMLDivElement | null) => element?.focus({ preventScroll: true });

function FieldSkeleton() {
    return (
        <div
            ref={focusOnMount}
            tabIndex={-1}
            className="rounded-xl flex min-h-11 min-w-0 flex-1 items-center gap-3 px-1"
        >
            <Skeleton className="size-5 shrink-0 rounded-full" />
            <Skeleton className="h-5 w-3/5 rounded-lg" />
        </div>
    );
}

export function CommandPaletteSkeleton({ open, onOpenChange }: SearchProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                size="wide"
                hideCloseButton
                instant
                className="top-[min(14svh,8rem)] flex translate-y-0 flex-col gap-0 overflow-hidden p-0"
            >
                <DialogTitle className="sr-only">Search workspace</DialogTitle>
                <div className="flex min-h-18 items-center gap-3 border-b border-twilight-border px-6 py-4">
                    <FieldSkeleton />
                    <DialogCloseButton className="-mr-2" aria-label="Close search" />
                </div>
                <div className="px-3 pb-3 pt-1">
                    <ResultsSkeleton rowClass="min-h-16 gap-3.5" iconClass="size-9 rounded-xl" />
                </div>
                <div className="flex gap-5 border-t border-twilight-border px-6 py-3.5">
                    <Skeleton className="h-5 w-20 rounded-md" />
                    <Skeleton className="h-5 w-14 rounded-md" />
                    <Skeleton className="h-5 w-16 rounded-md" />
                </div>
            </DialogContent>
        </Dialog>
    );
}

export function MobileSearchSkeleton({ open, onOpenChange }: SearchProps) {
    return (
        <FullPanel
            title="Search workspace"
            open={open}
            onClose={() => onOpenChange(false)}
            bar={
                <>
                    <Skeleton className="size-11 shrink-0 rounded-full" />
                    <div className="glass glass-edge relative flex h-12 min-w-0 flex-1 items-center rounded-full px-4">
                        <FieldSkeleton />
                    </div>
                    <Skeleton className="size-11 shrink-0 rounded-full" />
                </>
            }
        >
            <ResultsSkeleton rowClass="min-h-14 gap-3" iconClass="size-10 rounded-full" />
        </FullPanel>
    );
}
