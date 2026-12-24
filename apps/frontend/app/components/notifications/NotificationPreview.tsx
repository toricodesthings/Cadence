import { ActivityBadge } from "../primitives/ActivityBadge";
import { useRef, useState } from "react";
import type { AppNotification } from "../../lib/notifications/notification-model";
import { Bell, Expand } from "lucide-react";
import { useNotificationCenter } from "../../hooks/notifications/use-notification-center";
import { useOpenNotification } from "../../hooks/notifications/use-open-notification";
import { useUtilityNavigation } from "../../hooks/ui/use-utility-navigation";
import * as Popover from "../primitives/Popover";
import { Tip } from "../primitives/Tooltip";
import { NotificationRow } from "./NotificationRow";
import { HEADER_ICON_BUTTON } from "../layout/PageHeader";

function RecentNotifications({
    recent,
    unreadCount,
    onOpen,
    onDismiss,
}: {
    recent: AppNotification[];
    unreadCount: number;
    onOpen: (notification: AppNotification) => void;
    onDismiss: (id: string) => void;
}) {
    return (
        <>
            <div className="flex items-center justify-between gap-2 px-2 py-2">
                <h2 className="text-sm font-semibold text-twilight-text">Notifications</h2>
                {recent.length > 0 && (
                    <span className="text-xs tabular-nums text-twilight-text-muted">
                        {unreadCount ? `${unreadCount} unread` : "All caught up"}
                    </span>
                )}
            </div>
            <div
                className={`max-h-[min(18rem,60dvh)] overflow-y-auto overscroll-contain ${recent.length === 0 || recent.length === 3 ? "h-[min(18rem,60dvh)]" : ""}`}
            >
                {recent.length ? (
                    <ul className="space-y-1">
                        {recent.map((notification) => (
                            <NotificationRow
                                key={notification.id}
                                notification={notification}
                                compact
                                onOpen={() => onOpen(notification)}
                                onDismiss={() => onDismiss(notification.id)}
                            />
                        ))}
                    </ul>
                ) : (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                        <span className="flex size-14 items-center justify-center rounded-full bg-twilight-elevated/60 text-twilight-text-muted">
                            <Bell size={24} strokeWidth={1.5} aria-hidden="true" />
                        </span>
                        <p className="mt-4 font-display text-lg font-medium text-twilight-text-soft">All caught up.</p>
                    </div>
                )}
            </div>
        </>
    );
}

export function NotificationPreview({
    side = "right",
    placement = "rail",
}: {
    side?: "right" | "bottom";
    placement?: "rail" | "header";
}) {
    const [open, setOpen] = useState(false);
    const { notifications, unreadCount, markRead, dismiss } = useNotificationCenter();
    const { openNotifications } = useUtilityNavigation();
    const trigger = useRef<HTMLButtonElement>(null);
    const expanding = useRef(false);
    const handleOpen = useOpenNotification(markRead, () => setOpen(false));
    const recent = [...notifications].sort((a, b) => Date.parse(b.triggerAt) - Date.parse(a.triggerAt)).slice(0, 3);

    return (
        <Popover.Root modal={false} open={open} onOpenChange={setOpen}>
            <Tip label="Notifications" side={placement === "header" ? "bottom" : "right"}>
                <Popover.Trigger asChild>
                    <button
                        ref={trigger}
                        data-notification-trigger
                        type="button"
                        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
                        className={
                            placement === "header"
                                ? `${HEADER_ICON_BUTTON} relative`
                                : "btn-icon relative rounded-2xl text-twilight-text-muted hover:text-accent-primary hover:bg-accent-primary-dim focus-visible:ring-2 focus-visible:ring-accent-primary"
                        }
                    >
                        <Bell size={18} aria-hidden="true" />
                        {unreadCount > 0 && (
                            <ActivityBadge count={unreadCount} className="absolute right-0.5 top-0.5" />
                        )}
                    </button>
                </Popover.Trigger>
            </Tip>
            <Popover.Content
                side={side}
                align="end"
                className="notification-preview w-80 max-w-[calc(100vw-2rem)] overflow-hidden !p-2"
                aria-label="Recent notifications"
                onCloseAutoFocus={(event) => {
                    if (!expanding.current) return;
                    event.preventDefault();
                    expanding.current = false;
                }}
            >
                <RecentNotifications
                    recent={recent}
                    unreadCount={unreadCount}
                    onOpen={handleOpen}
                    onDismiss={(id) => {
                        trigger.current?.focus();
                        dismiss(id);
                    }}
                />
                <button
                    type="button"
                    onClick={() => {
                        expanding.current = true;
                        trigger.current?.focus();
                        setOpen(false);
                        openNotifications();
                    }}
                    className="mt-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-t border-twilight-border text-sm text-twilight-text-soft transition-colors hover:bg-twilight-surface focus-visible:ring-2 focus-visible:ring-accent-primary cursor-pointer"
                >
                    <Expand size={15} aria-hidden="true" />
                    {notifications.length
                        ? `View all ${notifications.length} notifications`
                        : "Open notification panel"}
                </button>
            </Popover.Content>
        </Popover.Root>
    );
}
