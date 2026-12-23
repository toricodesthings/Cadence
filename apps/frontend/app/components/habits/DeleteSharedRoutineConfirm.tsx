import { ConfirmDanger } from "../shared/ConfirmDanger";

export function DeleteSharedRoutineConfirm({
    open,
    onOpenChange,
    onDelete,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDelete: () => void;
}) {
    return (
        <ConfirmDanger
            trigger={null}
            open={open}
            onOpenChange={onOpenChange}
            title="Delete for everyone?"
            description="Everyone it's shared with won't see it anymore either."
            confirmLabel="Delete"
            onConfirm={() => {
                onDelete();
                onOpenChange(false);
            }}
        />
    );
}
