import type { ComponentProps } from "react";
import { DeviceOffer } from "./DeviceDelivery";
import { NotificationCenter } from "./NotificationCenter";

export function NotificationPanel(props: Omit<ComponentProps<typeof NotificationCenter>, "banner" | "fullPage">) {
    return <NotificationCenter {...props} banner={<DeviceOffer />} fullPage />;
}
