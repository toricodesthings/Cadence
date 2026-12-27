import { useRef } from "react";
import { Bell } from "lucide-react";
import { useUtilityNavigation } from "../../hooks/ui/use-utility-navigation";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useNotificationCenter } from "../../hooks/notifications/use-notification-center";
import { UtilitySheet } from "../shared/UtilitySheet";
import { Dialog, DialogContent, DialogTitle } from "../primitives/Dialog";
import { lazyWarm } from "../shared/lazy-named";
import { NotificationCenterSkeleton } from "./NotificationCenterSkeleton";

const NotificationPanel = lazyWarm(
    () => import("./NotificationPanel"),
    "NotificationPanel",
    NotificationCenterSkeleton,
);

export function NotificationsSheet() {
    const { notificationsOpen, close, openSettings } = useUtilityNavigation();
    const { isCompact, isTouch } = useShellMode();
    const notifications = useNotificationCenter();
    const heading = useRef<HTMLHeadingElement>(null);
    const opener = useRef<HTMLElement | null>(null);
    const restoreFocus = useRef(true);
    const content = (
        <NotificationPanel
            {...notifications}
            onClose={() => {
                restoreFocus.current = false;
            }}
            onOpenSettings={() => {
                restoreFocus.current = false;
                openSettings("notifications");
            }}
        />
    );

    if (isCompact && isTouch)
        return (
            <UtilitySheet title="Notifications" open={notificationsOpen} onClose={close} scrollable={false}>
                {content}
            </UtilitySheet>
        );

    return (
        <Dialog
            open={notificationsOpen}
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                size="wide"
                aria-label="Notifications"
                className="dialog-glow flex h-[min(calc(100svh-3rem),58rem)] flex-col gap-0 overflow-hidden p-6"
                onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    const focused = document.activeElement;
                    if (
                        focused instanceof HTMLElement &&
                        focused !== document.body &&
                        !focused.closest('[role="dialog"]')
                    )
                        opener.current = focused;
                    restoreFocus.current = true;
                    heading.current?.focus();
                }}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (!restoreFocus.current) return;
                    const target = opener.current?.isConnected
                        ? opener.current
                        : document.querySelector<HTMLElement>("[data-notification-trigger]");
                    target?.focus({ preventScroll: true });
                }}
            >
                <div className="mb-3 flex min-h-11 shrink-0 items-center justify-between gap-3 px-1">
                    <DialogTitle
                        ref={heading}
                        tabIndex={-1}
                        className="flex items-center gap-3 focus-visible:ring-2 focus-visible:ring-accent-primary"
                    >
                        <Bell size={20} className="dialog-glow-icon shrink-0" aria-hidden="true" />
                        Notifications
                    </DialogTitle>
                </div>
                {content}
            </DialogContent>
        </Dialog>
    );
}
