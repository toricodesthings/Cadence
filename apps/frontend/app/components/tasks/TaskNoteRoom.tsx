import { Suspense, useEffect } from "react";
import { AnimatePresence, m } from "framer-motion";
import { ChevronLeft, X } from "lucide-react";
import { useReducedMotionSetting } from "../../hooks/ui/use-reduced-motion";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useNoteRoomStore } from "../../stores/note-room-store";
import { PAGE_HEADER_SURFACE, PageHeader } from "../layout/PageHeader";
import { Button } from "../primitives/Button";
import { Skeleton } from "../primitives/Skeleton";
import { Tip } from "../primitives/Tooltip";
import { ImmersiveDetailLayout } from "../shared/ImmersiveDetailLayout";
import { lazyNamed } from "../shared/lazy-named";

const TaskNoteRoomContents = lazyNamed(() => import("./TaskNoteRoomContents"), "TaskNoteRoomContents");

const LINES = ["w-11/12", "w-4/5", "w-full", "w-2/3", "w-5/6", "w-1/2"];

function TaskNoteRoomSkeleton({ taskTitle, onClose }: { taskTitle: string; onClose: () => void }) {
    const { isPhone } = useShellMode();
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const close = (
        <Tip label="Close note">
            <Button variant="ghost" size="icon" aria-label="Close note" onClick={onClose}>
                {isPhone ? <ChevronLeft size={22} aria-hidden="true" /> : <X size={18} aria-hidden="true" />}
            </Button>
        </Tip>
    );
    return (
        <ImmersiveDetailLayout
            mode="focus"
            className="note-room"
            header={
                isPhone ? (
                    <header className={`${PAGE_HEADER_SURFACE} safe-header-top px-4 pb-2`}>
                        <div className="header-glass -ml-1 flex min-h-[52px] w-fit items-center">{close}</div>
                    </header>
                ) : (
                    <PageHeader title={taskTitle} actions={close} />
                )
            }
        >
            <div role="status" aria-label="Loading note" className="flex h-full flex-col">
                {isPhone ? null : (
                    <div className="shrink-0 px-4 py-2 sm:px-8">
                        <Skeleton className="h-11 w-full max-w-2xl rounded-2xl" />
                    </div>
                )}
                <div
                    className={
                        isPhone
                            ? "flex flex-col gap-4 px-4 pt-2"
                            : "mx-auto flex w-full max-w-[44rem] flex-col gap-4 px-6 py-8 sm:px-10"
                    }
                >
                    {isPhone ? (
                        <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight text-twilight-text">
                            {taskTitle}
                        </h1>
                    ) : null}
                    {LINES.map((width) => (
                        <Skeleton key={width} className={`h-4 rounded-lg ${width}`} />
                    ))}
                </div>
            </div>
        </ImmersiveDetailLayout>
    );
}

export function TaskNoteRoom() {
    const { taskId, taskTitle, close } = useNoteRoomStore();
    const reduced = useReducedMotionSetting();
    return (
        <AnimatePresence>
            {taskId !== null && (
                <m.div
                    key="note-room"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.2 }}
                    className="layer-fullscreen-surface fixed inset-0"
                >
                    <Suspense fallback={<TaskNoteRoomSkeleton taskTitle={taskTitle} onClose={close} />}>
                        <TaskNoteRoomContents taskId={taskId} taskTitle={taskTitle} onClose={close} />
                    </Suspense>
                </m.div>
            )}
        </AnimatePresence>
    );
}
