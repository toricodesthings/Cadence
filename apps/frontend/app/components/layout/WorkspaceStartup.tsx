import { useEffect, useRef, useState, type ReactNode, useEffectEvent } from "react";
import { useIsRestoring, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { StartupRenderContext, StartupReadyContext, useWorkspaceStartup } from "../../hooks/core/use-workspace-startup";
import { useSettings } from "../../hooks/core/use-settings";
import { setDiagnosticsEnabled, setCrashReportsEnabled, trackPerformance } from "../../lib/api/track-event";
import { collectStartupSamples, startupFailureSample, startupMark, startupRoute } from "../../lib/startup-timing";
import { IS_DESKTOP_RUNTIME } from "../../platform/runtime";
import { isWorkspacePath } from "../../lib/auth/workspace-path";
import { Button } from "../primitives/Button";
import { Loading } from "../shared/Loading";

type CacheClass = "warm" | "cold" | "provisional" | "unknown";

function cacheClassOf(client: QueryClient): "warm" | "cold" {
    return client
        .getQueryCache()
        .getAll()
        .some(
            (q) =>
                q.isActive() &&
                ["tasks", "projects", "tags", "inbox", "habits", "subtasks", "notes"].includes(String(q.queryKey[0])) &&
                q.state.data !== undefined &&
                q.state.dataUpdatedAt < performance.timeOrigin,
        )
        ? "warm"
        : "cold";
}

function sampleContext(route: ReturnType<typeof startupRoute>, cache: CacheClass) {
    return {
        route,
        cache,
        platform: IS_DESKTOP_RUNTIME ? "desktop" : "web",
        viewport: document.documentElement.clientWidth < 1120 ? "compact" : "wide",
    } as const;
}

function isOnScreen(img: HTMLImageElement) {
    const r = img.getBoundingClientRect();
    return (
        r.width > 0 &&
        r.height > 0 &&
        r.top < document.documentElement.clientHeight &&
        r.bottom > 0 &&
        r.left < document.documentElement.clientWidth &&
        r.right > 0
    );
}

function measureReveal(done: (result: "timeout" | PromiseSettledResult<unknown>[]) => void): () => void {
    startupMark("visible_assets.start");
    startupMark("reveal_frame.start");
    let frame = 0;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), 20_000);
    });
    const frameReady = Promise.race([
        new Promise<void>((resolve) => {
            frame = requestAnimationFrame(() => {
                frame = requestAnimationFrame(() => {
                    startupMark("reveal_frame.ready");
                    resolve();
                });
            });
        }),
        timeout,
    ]);
    const assets = Promise.allSettled([
        document.fonts?.ready ?? Promise.resolve(),
        ...Array.from(document.querySelectorAll<HTMLImageElement>("img"))
            .filter(isOnScreen)
            .map((img) => img.decode?.() ?? Promise.resolve()),
    ]);
    const assetResult = Promise.race([assets, timeout]).then((result) => {
        if (active) startupMark("visible_assets.ready");
        return result;
    });
    void Promise.all([assetResult, frameReady]).then(([result]) => {
        clearTimeout(timer);
        if (active) done(result);
    });
    return () => {
        active = false;
        cancelAnimationFrame(frame);
        clearTimeout(timer);
    };
}

type StartupState = ReturnType<typeof useWorkspaceStartup>["state"];

function reportFailureOnce(state: StartupState, reported: Set<string>, context: ReturnType<typeof sampleContext>) {
    if ((state !== "error" && state !== "offline") || reported.has(state)) return;
    reported.add(state);
    const sample = startupFailureSample(context, state === "offline" ? "network_unavailable" : "error");
    if (sample) trackPerformance([sample]);
}

function markAssetsOutcome(
    samples: ReturnType<typeof collectStartupSamples>,
    result: "timeout" | PromiseSettledResult<unknown>[],
) {
    const visible = samples.find((s) => s.phase === "visible_assets");
    if (visible && result === "timeout") visible.outcome = "timeout";
    else if (visible && Array.isArray(result) && result.some((asset) => asset.status === "rejected"))
        visible.outcome = "error";
}

function startupMessage(state: StartupState, slow: boolean) {
    if (state === "offline") return "You're offline. Connect to load this workspace.";
    if (state === "error") return "We couldn't load your workspace. Please try again.";
    return slow ? "Your workspace is taking longer than usual to load." : null;
}

type CacheClassRef = { current: CacheClass };

function classifyCacheOnce(cacheClass: CacheClassRef, restoring: boolean, client: QueryClient) {
    if (!restoring && cacheClass.current === "unknown") cacheClass.current = cacheClassOf(client);
}

function noteProvisionalStart(
    status: ReturnType<typeof useAuthState>["status"],
    reported: boolean,
    cacheClass: CacheClassRef,
) {
    if (status === "provisional" && !reported) cacheClass.current = "provisional";
}

function reportRevealOnce(reported: { current: boolean }, context: () => ReturnType<typeof sampleContext>) {
    reported.current = true;
    let delivered = false;
    const cancel = measureReveal((result) => {
        const samples = collectStartupSamples(context());
        markAssetsOutcome(samples, result);
        trackPerformance(samples);
        delivered = true;
    });
    return () => {
        cancel();
        if (!delivered) reported.current = false;
    };
}

function useRevealed(pending: boolean) {
    const [revealed, setRevealed] = useState(false);
    if (pending && revealed) setRevealed(false);
    useEffect(() => {
        if (pending) return;
        let frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => setRevealed(true));
        });
        return () => cancelAnimationFrame(frame);
    }, [pending]);
    return revealed;
}

function useTelemetryConsent(settings: ReturnType<typeof useSettings>["data"]) {
    const hasSettings = Boolean(settings);
    const usageDiagnostics = settings?.privacy?.usageDiagnostics;
    const crashReports = settings?.privacy?.crashReports;

    useEffect(() => {
        setDiagnosticsEnabled(hasSettings && usageDiagnostics !== false);
        setCrashReportsEnabled(hasSettings && crashReports !== false);
    }, [hasSettings, usageDiagnostics, crashReports]);
    return { hasSettings, usageDiagnostics };
}

type StartupLoadingProps = { state: StartupState; progress: number; slow: boolean; retry: () => void };

function StartupLoading({ state, progress, slow, retry }: StartupLoadingProps) {
    const message = startupMessage(state, slow);
    const failed = state === "error" || state === "offline";
    return (
        <Loading title="Preparing your workspace" progress={progress}>
            {message && (
                <p role="status" className="mt-6 max-w-sm px-4 text-sm text-twilight-text-soft">
                    {message}
                </p>
            )}
            {failed && (
                <Button variant="secondary" className="mt-4" onClick={retry}>
                    Try again
                </Button>
            )}
            {slow && !failed && (
                <Button variant="secondary" className="mt-4" onClick={() => window.location.reload()}>
                    Reload
                </Button>
            )}
        </Loading>
    );
}

export function WorkspaceStartup({ children }: { children: ReactNode }) {
    const { pathname } = useLocation();
    const { authReady, isAuthenticated, status } = useAuthState();
    const { data: settings } = useSettings();
    const client = useQueryClient();
    const restoring = useIsRestoring();
    const reported = useRef(false);
    const entryRoute = useRef(startupRoute(pathname));
    const cacheClass = useRef<CacheClass>("unknown");
    const reportedFailures = useRef(new Set<string>());
    const { pending, state, progress, slow, retry, trackRender } = useWorkspaceStartup(
        authReady && isAuthenticated && isWorkspacePath(pathname),
        pathname,
    );
    const revealed = useRevealed(pending);
    const hidden = pending || !revealed;
    const noteStart = useEffectEvent(() => noteProvisionalStart(status, reported.current, cacheClass));
    const { hasSettings, usageDiagnostics } = useTelemetryConsent(settings);

    useEffect(() => {
        if (!authReady || !isAuthenticated || !isWorkspacePath(pathname)) return;
        classifyCacheOnce(cacheClass, restoring, client);
        if (pending) {
            startupMark("required_data.start");
            if (usageDiagnostics)
                reportFailureOnce(
                    state,
                    reportedFailures.current,
                    sampleContext(entryRoute.current, cacheClass.current),
                );
            return;
        }
        if (hidden) return;
        startupMark("reveal.ready");
        noteStart();
        if (!hasSettings || usageDiagnostics === false || reported.current) return;
        return reportRevealOnce(reported, () => sampleContext(entryRoute.current, cacheClass.current));
    }, [
        authReady,
        isAuthenticated,
        pending,
        hidden,
        state,
        pathname,
        client,
        restoring,
        usageDiagnostics,
        hasSettings,
    ]);
    return (
        <StartupRenderContext value={trackRender}>
            <StartupReadyContext value={!pending && authReady && isAuthenticated}>
                <div
                    inert={hidden}
                    aria-hidden={hidden || undefined}
                    data-startup-hidden={hidden || undefined}
                    style={hidden ? { visibility: "hidden" } : undefined}
                >
                    {children}
                </div>
                {pending && <StartupLoading state={state} progress={progress} slow={slow} retry={retry} />}
            </StartupReadyContext>
        </StartupRenderContext>
    );
}
