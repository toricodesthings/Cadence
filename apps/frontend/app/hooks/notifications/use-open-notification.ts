import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { openReminderUrl } from "@cadence/domain/reminders";
import type { AppNotification } from "../../lib/notifications/notification-model";

export function useOpenNotification(markRead: (id: string) => void, onClose: () => void) {
    const navigate = useNavigate();
    const location = useLocation();
    return (notification: AppNotification) => {
        markRead(notification.id);
        const url = openReminderUrl(notification);
        if (!url) return;
        navigate(url, {
            replace: new URLSearchParams(location.search).has("notifications"),
        });
        onClose();
    };
}

export function useNotificationTapRouting() {
    const navigate = useNavigate();
    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            const { type, route } = (event.data ?? {}) as { type?: string; route?: unknown };
            if (
                type === "cadence:open" &&
                typeof route === "string" &&
                route.startsWith("/") &&
                !route.startsWith("//")
            )
                navigate(route);
        };
        navigator.serviceWorker?.addEventListener("message", onMessage);
        return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
    }, [navigate]);
}
