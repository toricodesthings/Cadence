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

function revokedCopyOf(reason: string | null) {
    if (reason === "disconnected") {
        return {
            title: "Cadence was disconnected",
            description: "You disconnected Cadence from your Mistwood account. Sign in again to reconnect.",
        };
    }
    if (reason === "deleted") {
        return {
            title: "Your account was deleted",
            description: "Your Mistwood account and Cadence data have been deleted.",
        };
    }
    if (reason === "signed_out") {
        return {
            title: "You signed out of Mistwood",
            description: "Your Mistwood session ended, so you were signed out of Cadence.",
        };
    }
    return null;
}

function readAuthLocation(location: ReturnType<typeof useLocation>) {
    const searchParams = new URLSearchParams(location.search);
    const stateFrom =
        typeof location.state === "object" && location.state && "from" in location.state
            ? String(location.state.from)
            : null;
    return {
        authError: searchParams.get("auth_error"),
        signedOut: searchParams.get("signed_out") === "1",
        revokedCopy: revokedCopyOf(searchParams.get("revoked")),
        returnTo: normalizeRedirectTo(searchParams.get("return") ?? searchParams.get("redirectTo") ?? stateFrom ?? "/"),
    };
}

function signedOutCard(startSignIn: () => void) {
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

function signInProgress(waitingOnBrowser: boolean, startSignIn: () => void) {
    if (!waitingOnBrowser) return <Loading title="Signing in" />;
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

export default function AuthPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { authReady, isAuthenticated } = useAuthState();
    const [desktopError, setDesktopError] = useState(false);
    const [desktopPending, setDesktopPending] = useState(false);
    const [bounced] = useState(() => !IS_DESKTOP_RUNTIME && isWithinSignInLoopCooldown());

    const { authError, signedOut, revokedCopy, returnTo } = readAuthLocation(location);
    const isRevoked = revokedCopy !== null;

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

    if (revokedCopy) {
        return (
            <CardPage
                title={revokedCopy.title}
                description={revokedCopy.description}
                actions={
                    <Button variant="primary" size="md" onClick={startSignIn}>
                        Sign in
                    </Button>
                }
            />
        );
    }

    if (signedOut) return signedOutCard(startSignIn);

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

    return signInProgress(IS_DESKTOP_RUNTIME && (desktopPending || authReady), startSignIn);
}
