import { WS_CLOSE } from "@cadence/contracts/constants";

export function forbidSockets(sockets: WebSocket[], reason: string): void {
    for (const ws of sockets) {
        try {
            ws.close(WS_CLOSE.forbidden, reason);
        } catch {}
    }
}
