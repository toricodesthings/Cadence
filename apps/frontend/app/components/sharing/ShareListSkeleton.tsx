import type { Project } from "@cadence/contracts/project";
import { Skeleton } from "../primitives/Skeleton";
import { shareTitle, ShareSheetShell } from "./ShareSheetShell";

export function PeopleSkeleton({ project }: { project: Project }) {
    return (
        <div
            role="status"
            aria-label="Loading people"
            className="flex flex-col gap-0.5 rounded-[22px] surface-item p-1.5"
        >
            {Array.from({ length: project.members?.length || 1 }, (_, i) => (
                <div key={i} className="flex min-h-15 items-center gap-3 px-2.5 py-1.5">
                    <Skeleton className="size-8 shrink-0 rounded-full" />
                    <Skeleton className="h-4 w-2/5 rounded-lg" />
                    <Skeleton className="ml-auto h-7 w-20 rounded-full" />
                </div>
            ))}
        </div>
    );
}

export function ShareListSkeleton({
    project,
    open,
    onOpenChange,
}: {
    project: Project;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    return (
        <ShareSheetShell
            title={shareTitle(project)}
            description="The people in this list, and what they can do."
            open={open}
            onOpenChange={onOpenChange}
        >
            {({ withDone }) => (
                <div className="flex flex-col gap-4">
                    <PeopleSkeleton project={project} />
                    {project.access === "owner" ? (
                        <div className="flex flex-col gap-1.5 rounded-[22px] surface-item p-1.5">
                            <div className="flex min-h-14 items-center gap-3 px-2.5 py-2">
                                <Skeleton className="size-8 shrink-0 rounded-full" />
                                <Skeleton className="h-4 w-2/5 rounded-lg" />
                                <Skeleton className="ml-auto h-8 w-24 rounded-full" />
                            </div>
                            <Skeleton className="h-11 rounded-2xl" />
                        </div>
                    ) : null}
                    <div className="flex border-t border-twilight-border/60 pt-3">
                        {withDone ? <Skeleton className="ml-auto h-11 w-24" /> : null}
                    </div>
                </div>
            )}
        </ShareSheetShell>
    );
}
