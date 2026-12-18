import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useDocumentTitle } from "../hooks/core/use-document-title";
import { useAuthState } from "../hooks/auth/use-auth-state";
import { Button } from "../components/primitives/Button";
import { CardPage } from "../components/shared/CardPage";
import { Loading } from "../components/shared/Loading";
import { API_BASE_URL, MISTWOOD_ACCOUNT_URL } from "../lib/env";
import { isWithinSignInLoopCooldown, markSignInAttempt } from "../lib/auth/session";
import { beginMistwoodSignIn, IS_DESKTOP_RUNTIME, normalizeRedirectTo, openExternalUrl } from "../platform/runtime";

export function buildWebSignInUrl(returnTo: string): string {
    return `${API_BASE_URL}/api/v1/session/sign-in?return=${encodeURIComponent(normalizeRedirectTo(returnTo))}`;
}

export default function AuthPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { authReady, isAuthenticated } = useAuthState();
    const [desktopError, setDesktopError] = useState(false);
    const [desktopPending, setDesktopPending] = useState(false);
    const [bounced] = useState(() => !IS_DESKTOP_RUNTIME && isWithinSignInLoopCooldown());

    const searchParams = new URLSearchParams(location.search);
    const authError = searchParams.get("auth_error");
    const signedOut = searchParams.get("signed_out") === "1";
    const revoked = searchParams.get("revoked");
    const isRevoked = revoked === "disconnected" || revoked === "signed_out" || revoked === "deleted";
    const stateFrom =
        typeof location.state === "object" && location.state && "from" in location.state
            ? String(location.state.from)
            : null;
    const returnTo = normalizeRedirectTo(
        searchParams.get("return") ?? searchParams.get("redirectTo") ?? stateFrom ?? "/",
    );

    useDocumentTitle("Sign In · Cadence");

    const startSignIn = useCallback(() => {
        if (IS_DESKTOP_RUNTIME) {
            setDesktopError(false);
            setDesktopPending(true);
            void beginMistwoodSignIn(returnTo).catch(() => {
                setDesktopPending(false);
                setDesktopError(true);
            });
            return;
        }

        markSignInAttempt();
        window.location.assign(buildWebSignInUrl(returnTo));
    }, [returnTo]);

    useEffect(() => {
        if (!authReady) return;
        if (isAuthenticated) {
            navigate(returnTo, { replace: true });
            return;
        }
        if (authError || signedOut || isRevoked || bounced || desktopError || desktopPending) return;
        startSignIn();
    }, [
        authError,
        authReady,
        bounced,
        desktopError,
        desktopPending,
        isAuthenticated,
        isRevoked,
        navigate,
        returnTo,
        signedOut,
        startSignIn,
    ]);

    if (authReady && isAuthenticated) return <Loading />;

    if (isRevoked) {
        const title =
            revoked === "disconnected"
                ? "Cadence was disconnected"
                : revoked === "deleted"
                  ? "Your account was deleted"
                  : "You signed out of Mistwood";
        const description =
            revoked === "disconnected"
                ? "You disconnected Cadence from your Mistwood account. Sign in again to reconnect."
                : revoked === "deleted"
                  ? "Your Mistwood account and Cadence data have been deleted."
                  : "Your Mistwood session ended, so you were signed out of Cadence.";
        return (
            <CardPage
                title={title}
                description={description}
                actions={
                    <Button variant="primary" size="md" onClick={startSignIn}>
                        Sign in
                    </Button>
                }
            />
        );
    }

    if (signedOut) {
        return (
            <CardPage
                title="You're signed out"
                description="Sign back in whenever you're ready, or manage your Mistwood account to switch accounts."
                actions={
                    <div className="flex flex-col gap-2 w-full">
                        <Button variant="primary" size="md" onClick={startSignIn}>
                            Sign in
                        </Button>
                        <Button variant="ghost" size="md" onClick={() => void openExternalUrl(MISTWOOD_ACCOUNT_URL)}>
                            Manage your Mistwood account
                        </Button>
                    </div>
                }
            />
        );
    }

    if (authError || desktopError || bounced) {
        return (
            <CardPage
                title="Sign-in didn't finish. Try again."
                actions={
                    <Button variant="primary" size="md" onClick={startSignIn}>
                        Try again
                    </Button>
                }
            />
        );
    }

    if (IS_DESKTOP_RUNTIME && (desktopPending || authReady)) {
        return (
            <CardPage
                title="Finish signing in in your browser"
                description="Cadence will continue automatically once you're signed in."
                actions={
                    <Button variant="secondary" size="md" onClick={startSignIn}>
                        Try again
                    </Button>
                }
            />
        );
    }

    return <Loading title="Signing in" />;
}
