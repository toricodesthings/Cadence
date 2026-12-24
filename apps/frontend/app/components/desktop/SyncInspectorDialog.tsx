import { RefreshCw, WifiOff, TriangleAlert, CheckCircle2, Clock } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../primitives/Dialog";
import { useMutationOutbox } from "../../lib/api/mutation-outbox";
import { useWorkspaceSync } from "../../hooks/core/use-workspace-sync";
import { useAvailableDesktopUpdate } from "../../platform/desktop-update-state";
import { useOnlineStatus } from "../../hooks/core/use-online-status";
import { formatTime } from "../../lib/utils/date-format";

export function SyncInspectorDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const isOnline = useOnlineStatus();
    const outbox = useMutationOutbox();
    const { sync, isSyncing, lastSyncedAt } = useWorkspaceSync();
    const update = useAvailableDesktopUpdate();

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="p-0 sm:max-w-2xl">
                <div className="border-b border-twilight-border px-6 py-5">
                    <DialogTitle className="font-display text-2xl text-twilight-text">Sync Inspector</DialogTitle>
                    <DialogDescription className="mt-2 text-sm text-twilight-text-muted">
                        Inspect the current desktop sync state, queued offline changes, and pending updates.
                    </DialogDescription>
                </div>

                <div className="grid gap-4 px-6 py-6 md:grid-cols-2">
                    <div className="rounded-2xl border border-wash/[0.08] bg-wash/[0.03] p-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-twilight-text">
                            {isOnline ? (
                                <CheckCircle2 size={16} className="text-accent-primary" />
                            ) : (
                                <WifiOff size={16} className="text-caution" />
                            )}
                            Connectivity
                        </div>
                        <p className="mt-3 text-sm text-twilight-text-soft">
                            {isOnline
                                ? "Online and ready to sync."
                                : "Offline. Cadence will queue local changes until the connection returns."}
                        </p>
                    </div>

                    <div className="rounded-2xl border border-wash/[0.08] bg-wash/[0.03] p-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-twilight-text">
                            <Clock size={16} className="text-moonlit" />
                            Last activity
                        </div>
                        <p className="mt-3 text-sm text-twilight-text-soft">
                            {lastSyncedAt
                                ? `Manual sync completed at ${formatTime(lastSyncedAt.toISOString())}.`
                                : "No manual sync has been run in this session."}
                        </p>
                    </div>

                    <div className="rounded-2xl border border-wash/[0.08] bg-wash/[0.03] p-4 md:col-span-2">
                        <div className="flex flex-wrap items-center gap-3 text-sm font-semibold text-twilight-text">
                            <RefreshCw
                                size={16}
                                className={
                                    isSyncing || outbox.replaying > 0
                                        ? "sync-spin text-moonlit"
                                        : "text-twilight-text-soft"
                                }
                            />
                            Mutation outbox
                        </div>

                        <div className="mt-4 grid gap-3 sm:grid-cols-3">
                            <div className="rounded-2xl border border-wash/[0.06] bg-scrim/20 p-3">
                                <p className="text-[11px] uppercase tracking-[0.16em] text-twilight-text-muted">
                                    Pending
                                </p>
                                <p className="mt-2 text-2xl font-semibold text-twilight-text">{outbox.pending}</p>
                            </div>
                            <div className="rounded-2xl border border-wash/[0.06] bg-scrim/20 p-3">
                                <p className="text-[11px] uppercase tracking-[0.16em] text-twilight-text-muted">
                                    Replaying
                                </p>
                                <p className="mt-2 text-2xl font-semibold text-twilight-text">{outbox.replaying}</p>
                            </div>
                            <div className="rounded-2xl border border-wash/[0.06] bg-scrim/20 p-3">
                                <p className="text-[11px] uppercase tracking-[0.16em] text-twilight-text-muted">
                                    Failed
                                </p>
                                <p className="mt-2 text-2xl font-semibold text-twilight-text">{outbox.failed.length}</p>
                            </div>
                        </div>

                        {outbox.failed.length > 0 ? (
                            <div className="mt-4 rounded-2xl border border-feedback-error/20 bg-feedback-error/[0.06] p-4 text-sm text-twilight-text-soft">
                                <div className="flex items-center gap-2 font-medium text-twilight-text">
                                    <TriangleAlert size={16} className="text-feedback-error" />
                                    Failed sync attempts need attention
                                </div>
                                <p className="mt-2">
                                    Retry them once the connection is stable. To drop one, use Review in the banner at
                                    the top.
                                </p>
                            </div>
                        ) : null}
                    </div>

                    <div className="rounded-2xl border border-wash/[0.08] bg-wash/[0.03] p-4 md:col-span-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-twilight-text">
                            <CheckCircle2 size={16} className="text-accent-primary" />
                            Updates
                        </div>
                        <p className="mt-3 text-sm text-twilight-text-soft">
                            {update
                                ? `Cadence ${update.version} is ready to install.`
                                : "No desktop update is currently staged."}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-twilight-border px-6 py-4">
                    {outbox.failed.length > 0 ? (
                        <button
                            type="button"
                            onClick={() => outbox.retryFailed()}
                            className="rounded-xl border border-accent-primary/25 bg-accent-primary/10 px-4 py-2 text-sm font-medium text-accent-primary transition-colors hover:bg-accent-primary/16"
                        >
                            Retry failed sync
                        </button>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => void sync()}
                        className="rounded-xl border border-moonlit/25 bg-moonlit/10 px-4 py-2 text-sm font-medium text-moonlit transition-colors hover:bg-moonlit/16"
                    >
                        {isSyncing ? "Syncing…" : "Sync now"}
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
