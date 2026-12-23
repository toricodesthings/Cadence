import { Composer } from "../shared/Composer";
import { useTaskComposer } from "./TaskComposer";

/** The task composer as its own sheet, for places that only need to say what a new task starts with. */
export function TaskComposerSheet({
    open,
    onClose,
    ...options
}: { open: boolean; onClose: () => void } & Omit<
    Parameters<typeof useTaskComposer>[0],
    "open" | "onSaved" | "onSubmitted"
>) {
    const { reset, ...draft } = useTaskComposer({
        ...options,
        open,
        onSaved: () => undefined,
        onSubmitted: onClose,
    });
    return (
        <Composer
            open={open}
            onClose={() => {
                reset();
                onClose();
            }}
            {...draft}
        />
    );
}
