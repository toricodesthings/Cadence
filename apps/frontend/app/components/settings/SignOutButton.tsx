import { LogOut } from "lucide-react";
import { useSignOut } from "../../hooks/auth/use-sign-out";
import { toastError } from "../../lib/utils/error-toast";

export function SignOutButton() {
    const { signOut, pending, dialog } = useSignOut();
    return (
        <>
            <button
                type="button"
                disabled={pending}
                className="flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-twilight-border px-4 py-3 text-feedback-error transition-colors hover:bg-twilight-surface disabled:opacity-60"
                onClick={() =>
                    void signOut().catch((error: unknown) => toastError(error, "Couldn’t sign out right now."))
                }
            >
                <LogOut size={20} aria-hidden="true" />
                {pending ? "Signing out…" : "Sign out"}
            </button>
            {dialog}
        </>
    );
}
