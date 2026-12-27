import type { ReactNode } from "react";
import { Users } from "lucide-react";
import type { Project } from "@cadence/contracts/project";
import * as Dialog from "../primitives/Dialog";
import { UtilitySheet } from "../shared/UtilitySheet";
import { useShellMode } from "../../hooks/ui/use-shell-mode";

export const shareTitle = (project: Project) => (project.access === "owner" ? `Share “${project.name}”` : project.name);

export function ShareSheetShell({
    title,
    description,
    open,
    onOpenChange,
    children,
}: {
    title: string;
    description: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: (opts: { onClose: () => void; withDone: boolean }) => ReactNode;
}) {
    const { isPhone, isTouch } = useShellMode();
    const close = () => onOpenChange(false);

    if (isPhone && isTouch) {
        return (
            <UtilitySheet title={title} open={open} onClose={close} fit>
                {children({ onClose: close, withDone: false })}
            </UtilitySheet>
        );
    }

    return (
        <Dialog.Dialog open={open} onOpenChange={onOpenChange}>
            <Dialog.DialogContent size="md">
                <Dialog.DialogHeader>
                    <Dialog.DialogTitle className="flex items-center gap-2">
                        <Users size={18} aria-hidden="true" className="shrink-0" />
                        <span>{title}</span>
                    </Dialog.DialogTitle>
                    <Dialog.DialogDescription className="sr-only">{description}</Dialog.DialogDescription>
                </Dialog.DialogHeader>
                {children({ onClose: close, withDone: true })}
            </Dialog.DialogContent>
        </Dialog.Dialog>
    );
}
