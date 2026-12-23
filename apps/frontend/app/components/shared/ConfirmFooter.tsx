import type { ReactElement } from "react";
import * as AlertDialog from "../primitives/AlertDialog";
import { Button } from "../primitives/Button";

/** The two ways out of an alert: a quiet cancel, and the action button passed as the child. */
export function ConfirmFooter({
    cancelLabel = "Cancel",
    cancelDisabled,
    size = "md",
    children,
}: {
    cancelLabel?: string;
    cancelDisabled?: boolean;
    size?: "sm" | "md";
    children: ReactElement;
}) {
    return (
        <AlertDialog.Footer>
            <AlertDialog.Cancel asChild>
                <Button variant="ghost" size={size} disabled={cancelDisabled}>
                    {cancelLabel}
                </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>{children}</AlertDialog.Action>
        </AlertDialog.Footer>
    );
}
