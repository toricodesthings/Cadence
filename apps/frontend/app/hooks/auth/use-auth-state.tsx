import {
    createContext,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useState,
    useCallback,
    useRef,
    type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { clearAllDeviceLocationData } from "../../lib/location/device-location";
import { clearCachedBackgroundImages, setBackgroundCacheSessionActive } from "../../lib/themes/background-image-cache";
import {
    clearSignInAttempt,
    fetchWebSession,
    jwtExpiry,
    signOutWebSession,
    subscribeSessionExpiry,
    subscribeSessionRevoked,
    type AuthSessionData,
} from "../../lib/auth/session";
import {
    clearDesktopAuthSession,
    readDesktopAuthSession,
    refreshDesktopAuthSession,
    revokeDesktopRefreshToken,
    subscribeDesktopAuthSession,
    type DesktopAuthSessionData,
    type StoredDesktopAuthSession,
} from "../../lib/desktop-auth-session";
import { IS_DESKTOP_RUNTIME } from "../../platform/runtime";
import { clearAuthJwtCache, holdForSession, releaseSessionHold, seedAuthJwtCache } from "../../lib/api/client";
import { takePrefetchedSession } from "../../lib/auth/session-prefetch";
import { setDiagnosticsEnabled, setCrashReportsEnabled } from "../../lib/api/track-event";
import { startupMark, resetStartupTiming } from "../../lib/startup-timing";
import { isWorkspacePath } from "../../lib/auth/workspace-path";
import { forgetSavedWorkspace } from "../../lib/api/persister";
import { log } from "../../lib/log";
import { forgetIdentity, readIdentity, rememberIdentity } from "../../lib/auth/offline-identity";
import { useOnlineStatus } from "../core/use-online-status";

export type AuthState =
    | { status: "bootstrapping"; session: null }
    | { status: "refreshing"; session: null }
    | { status: "recoverable_error"; session: null }
    | { status: "anonymous"; session: null }
    | { status: "authenticated"; session: ResolvedSessionData }
    | { status: "offline"; session: DesktopAuthSessionData }
    | { status: "provisional"; session: DesktopAuthSessionData };

type AuthStatus = AuthState["status"];
type RecoveryState = "idle" | "refreshing" | "recoverable_error";

type ResolvedSessionData = AuthSessionData | DesktopAuthSessionData;

type AuthStateContextValue = AuthState & {
    status: AuthStatus;
    isAuthenticated: boolean;
    authReady: boolean;
    beginAuthRecovery: () => Promise<boolean>;
    completeSignOut: () => Promise<void>;
};

const AuthStateContext = createContext<AuthStateContextValue | null>(null);

function pickLiveSession(
    rejected: boolean,
    web: AuthSessionData | null,
    desktop: StoredDesktopAuthSession | null,
): ResolvedSessionData | null {
    return rejected ? null : (web ?? desktop?.data ?? null);
}

function dropAccountState(previous: string | null) {
    if (!previous) return;
    setDiagnosticsEnabled(false);
    setCrashReportsEnabled(false);
    clearAuthJwtCache();
    resetStartupTiming(false);
}

export function AuthStateProvider({ children }: { children: ReactNode }) {
    startupMark("session.start");
    const navigate = useNavigate();
    const location = useLocation();
    const online = useOnlineStatus();
    const [recoveryState, setRecoveryState] = useState<RecoveryState>("idle");
    const [webSession, setWebSession] = useState<AuthSessionData | null>(null);
    const [webPending, setWebPending] = useState(!IS_DESKTOP_RUNTIME);
    const [webError, setWebError] = useState<unknown>(null);
    const [desktopSession, setDesktopSession] = useState<StoredDesktopAuthSession | null>(null);
    const [desktopSessionLoaded, setDesktopSessionLoaded] = useState(!IS_DESKTOP_RUNTIME);
    const recoveryPromise = useRef<Promise<boolean> | null>(null);
    const authRevision = useRef(0);
    const signOutTargetRef = useRef<string | null>(null);
    const [sessionRejected, setSessionRejected] = useState(false);

    const liveSession = pickLiveSession(sessionRejected, webSession, desktopSession);
    const [identity, setIdentity] = useState(readIdentity);
    const offlineSession = useMemo<DesktopAuthSessionData | null>(
        () =>
            !sessionRejected && !liveSession && identity && (!online || (!webPending && Boolean(webError)))
                ? { user: { ...identity }, session: {} }
                : null,
        [identity, liveSession, online, sessionRejected, webError, webPending],
    );
    const provisionalSession = useMemo<DesktopAuthSessionData | null>(
        () =>
            !sessionRejected &&
            !liveSession &&
            !offlineSession &&
            identity &&
            (webPending || !desktopSessionLoaded) &&
            isWorkspacePath(location.pathname)
                ? { user: { ...identity }, session: {} }
                : null,
        [desktopSessionLoaded, identity, liveSession, location.pathname, offlineSession, sessionRejected, webPending],
    );
    const resolvedSession = liveSession ?? offlineSession ?? provisionalSession;
    const previousAccount = useRef<string | null>(null);

    const loadWebSession = useCallback(async () => {
        if (IS_DESKTOP_RUNTIME) return null;
        const revision = authRevision.current;
        setWebPending(true);
        setWebError(null);
        try {
            const prefetched = takePrefetchedSession();
            const early = prefetched ? await prefetched : null;
            if (revision !== authRevision.current) return null;
            if (early?.user.id) {
                setWebSession(early);
                setSessionRejected(false);
                setWebPending(false);
                return early;
            }
            const fresh = await fetchWebSession();
            if (revision !== authRevision.current) return null;
            setWebSession(fresh);
            if (fresh) setSessionRejected(false);
            setWebPending(false);
            return fresh;
        } catch (err) {
            if (revision !== authRevision.current) return null;
            setWebError(err);
            setWebPending(false);
            return null;
        }
    }, []);

    useEffect(() => {
        if (IS_DESKTOP_RUNTIME) return;
        void loadWebSession();
    }, [loadWebSession]);

    useLayoutEffect(() => {
        const userId = resolvedSession?.user.id ?? null;
        if (previousAccount.current !== userId) {
            dropAccountState(previousAccount.current);
            previousAccount.current = userId;
        }
        if (provisionalSession) {
            holdForSession();
            return;
        }
        if (userId) {
            startupMark("session.ready");
            seedAuthJwtCache(liveSession?.session?.token ?? desktopSession?.jwt, userId);
        }
        releaseSessionHold();
    }, [resolvedSession?.user.id, liveSession?.session?.token, desktopSession?.jwt, provisionalSession]);

    useEffect(() => {
        if (!liveSession?.user.id) return;
        signOutTargetRef.current = null;
        clearSignInAttempt();
        rememberIdentity(liveSession.user);
        setIdentity(readIdentity());
    }, [liveSession?.user]);

    const wasOnline = useRef(online);
    useEffect(() => {
        const reconnected = !wasOnline.current && online;
        wasOnline.current = online;
        if (reconnected && offlineSession && !IS_DESKTOP_RUNTIME) void loadWebSession();
    }, [offlineSession, online, loadWebSession]);

    useEffect(() => {
        setBackgroundCacheSessionActive(Boolean(resolvedSession?.user.id));
    }, [resolvedSession?.user.id]);

    const clearLocalSession = useCallback(() => {
        setDiagnosticsEnabled(false);
        setCrashReportsEnabled(false);
        setBackgroundCacheSessionActive(false);
        clearAuthJwtCache();
        forgetIdentity();
        setIdentity(null);
        clearAllDeviceLocationData();
        return Promise.all([
            clearCachedBackgroundImages().catch(() => undefined),
            forgetSavedWorkspace().catch((err: unknown) =>
                log.warn("cache", "Couldn't clear the saved workspace.", err),
            ),
        ]);
    }, []);

    useEffect(() => {
        if (!IS_DESKTOP_RUNTIME) {
            return;
        }

        let active = true;
        const apply = (stored: StoredDesktopAuthSession | null) => {
            if (!active) return;
            const valid =
                stored && (jwtExpiry(stored.jwt) > Date.now() || Boolean(stored.refreshToken)) ? stored : null;
            setDesktopSession(valid);
            if (valid) setSessionRejected(false);
            setDesktopSessionLoaded(true);
            return valid;
        };

        void readDesktopAuthSession()
            .then(async (stored) => {
                const expired = stored?.refreshToken && jwtExpiry(stored.jwt) <= Date.now();
                const revision = authRevision.current;
                const checked = active && expired ? await refreshDesktopAuthSession().catch(() => stored) : stored;
                if (!active) return;
                if (revision !== authRevision.current) setDesktopSessionLoaded(true);
                else if (!apply(checked)) void clearLocalSession();
            })
            .catch(() => apply(null));
        const unsubscribe = subscribeDesktopAuthSession(apply);

        return () => {
            active = false;
            unsubscribe();
        };
    }, [clearLocalSession]);

    useEffect(
        () =>
            subscribeSessionExpiry(() => {
                authRevision.current++;
                void clearLocalSession();
                setSessionRejected(true);
                setWebSession(null);
                setDesktopSession(null);
                setRecoveryState("idle");
                void clearDesktopAuthSession().catch(() => undefined);
            }),
        [clearLocalSession],
    );

    useEffect(
        () =>
            subscribeSessionRevoked((reason) => {
                authRevision.current++;
                const target = `/auth/sign-in?revoked=${reason}`;
                signOutTargetRef.current = target;
                void clearLocalSession();
                if (IS_DESKTOP_RUNTIME) {
                    void revokeDesktopRefreshToken()
                        .catch(() => undefined)
                        .finally(() => void clearDesktopAuthSession().catch(() => undefined));
                } else {
                    void signOutWebSession().catch(() => undefined);
                }
                navigate(target, { replace: true });
                setSessionRejected(true);
                setWebSession(null);
                setDesktopSession(null);
                setRecoveryState("idle");
            }),
        [clearLocalSession, navigate],
    );

    const authState = useMemo<AuthState>(() => {
        if (sessionRejected) return { status: "anonymous", session: null };
        if (recoveryState === "refreshing") return { status: "refreshing", session: null };
        if (liveSession) return { status: "authenticated", session: liveSession };
        if (offlineSession) return { status: "offline", session: offlineSession };
        if (provisionalSession) return { status: "provisional", session: provisionalSession };
        if (!desktopSessionLoaded || webPending) {
            return {
                status: recoveryState === "recoverable_error" ? "refreshing" : "bootstrapping",
                session: null,
            };
        }
        if (recoveryState === "recoverable_error") return { status: "recoverable_error", session: null };
        return { status: "anonymous", session: null };
    }, [
        desktopSessionLoaded,
        liveSession,
        offlineSession,
        provisionalSession,
        recoveryState,
        sessionRejected,
        webPending,
    ]);

    useEffect(() => {
        if (authState.status !== "anonymous") return;
        if (!isWorkspacePath(location.pathname)) return;
        if (signOutTargetRef.current) {
            navigate(signOutTargetRef.current, { replace: true });
            return;
        }
        navigate("/auth/sign-in", { replace: true, state: { from: location.pathname } });
    }, [authState.status, location.pathname, navigate]);

    const beginAuthRecovery = useCallback(async () => {
        if (recoveryPromise.current) {
            return recoveryPromise.current;
        }
        const revision = authRevision.current;
        recoveryPromise.current = (async () => {
            clearAuthJwtCache();
            setRecoveryState("refreshing");

            try {
                if (IS_DESKTOP_RUNTIME) {
                    const refreshed = await refreshDesktopAuthSession();
                    if (revision !== authRevision.current) return false;
                    if (refreshed?.data) {
                        setSessionRejected(false);
                        setDesktopSession(refreshed);
                        setRecoveryState("idle");
                        return true;
                    }
                    void clearLocalSession();
                } else {
                    const fresh = await fetchWebSession();
                    if (revision !== authRevision.current) return false;
                    if (fresh) {
                        setSessionRejected(false);
                        setWebSession(fresh);
                        setWebPending(false);
                        setRecoveryState("idle");
                        return true;
                    }
                }
            } catch {
                log.warn("auth-recovery", "Session check failed");
            } finally {
                recoveryPromise.current = null;
            }

            if (revision !== authRevision.current) return false;
            setRecoveryState("recoverable_error");
            return false;
        })();

        return recoveryPromise.current;
    }, [clearLocalSession]);

    const completeSignOut = useCallback(async () => {
        authRevision.current++;
        await clearLocalSession();
        if (IS_DESKTOP_RUNTIME) {
            await revokeDesktopRefreshToken().catch(() => {});
            await clearDesktopAuthSession().catch(() => {});
        } else {
            await signOutWebSession().catch((err: unknown) => {
                log.error("sign-out", "Couldn't end your session on the server.", err);
            });
        }
        signOutTargetRef.current = "/auth/sign-in?signed_out=1";
        setSessionRejected(true);
        setWebSession(null);
        setDesktopSession(null);
        setRecoveryState("idle");
        navigate("/auth/sign-in?signed_out=1", { replace: true });
    }, [clearLocalSession, navigate]);

    const value = useMemo<AuthStateContextValue>(
        () => ({
            ...authState,
            isAuthenticated: authState.session !== null,
            authReady:
                authState.status === "provisional" ||
                (desktopSessionLoaded &&
                    !webPending &&
                    authState.status !== "bootstrapping" &&
                    authState.status !== "refreshing"),
            beginAuthRecovery,
            completeSignOut,
        }),
        [authState, desktopSessionLoaded, webPending, beginAuthRecovery, completeSignOut],
    );

    return <AuthStateContext.Provider value={value}>{children}</AuthStateContext.Provider>;
}

export function useAuthState() {
    const value = useContext(AuthStateContext);
    if (!value) {
        throw new Error("useAuthState must be used within AuthStateProvider");
    }
    return value;
}
