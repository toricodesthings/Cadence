import { ConfirmFooter } from "../shared/ConfirmFooter";
import { create } from "zustand";
import type { Project } from "@cadence/contracts/project";
import { isSharedList } from "../../hooks/sharing/use-list-access";
import * as AlertDialog from "../primitives/AlertDialog";
import { Button } from "../primitives/Button";

interface PendingMove {
    listName: string;
    itemLabel: string;
    run: () => void;
}

const usePendingSharedMove = create<{ pending: PendingMove | null; setPending: (next: PendingMove | null) => void }>(
    (set) => ({
        pending: null,
        setPending: (pending) => set({ pending }),
    }),
);

export function guardMoveToShared(
    destProject: Project | undefined,
    alreadyShared: boolean,
    run: () => void,
    itemLabel = "task",
) {
    if (destProject && isSharedList(destProject) && !alreadyShared) {
        usePendingSharedMove.getState().setPending({ listName: destProject.name, itemLabel, run });
        return;
    }
    run();
}

export function SharedMoveConfirmHost() {
    const pending = usePendingSharedMove((s) => s.pending);
    const setPending = usePendingSharedMove((s) => s.setPending);
    if (!pending) return null;
    return (
        <MoveToSharedConfirm
            open
            onOpenChange={(open) => !open && setPending(null)}
            listName={pending.listName}
            itemLabel={pending.itemLabel}
            onConfirm={() => {
                setPending(null);
                pending.run();
            }}
        />
    );
}

export function MoveToSharedConfirm({
    open,
    onOpenChange,
    listName,
    itemLabel = "task",
    onConfirm,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    listName: string;
    itemLabel?: string;
    onConfirm: () => void;
}) {
    return (
        <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
            <AlertDialog.Content>
                <AlertDialog.Header>
                    <AlertDialog.Title>{`Move to "${listName}"?`}</AlertDialog.Title>
                    <AlertDialog.Description>
                        {`Everyone in ${listName} will see this ${itemLabel}, including its subtasks and note. Your reminder and tags stay private to you.`}
                    </AlertDialog.Description>
                </AlertDialog.Header>
                <ConfirmFooter size="sm">
                    <Button variant="primary" size="sm" onClick={onConfirm}>
                        Move to shared list
                    </Button>
                </ConfirmFooter>
            </AlertDialog.Content>
        </AlertDialog.Root>
    );
}
