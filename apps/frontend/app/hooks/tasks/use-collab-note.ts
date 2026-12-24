import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CollabNoteHandle, collabColorFor, type CollabSnapshot } from "../../lib/notes/collab-session";
import { useAuthState } from "../auth/use-auth-state";
import { useSettings } from "../core/use-settings";

const EMPTY: CollabSnapshot = { status: "connecting", peers: [] };
const NOOP_SUB = () => () => {};

function memberName(
    settings: ReturnType<typeof useSettings>["data"],
    session: ReturnType<typeof useAuthState>["session"],
) {
    return settings?.profile?.name?.trim() || session?.user.name?.trim() || "Member";
}

export function useCollabNote(taskId: string | null | undefined, enabled: boolean, present = true) {
    const { authReady, isAuthenticated, session } = useAuthState();
    const { data: settings } = useSettings();
    const userId = session?.user.id ?? "";
    const userName = memberName(settings, session);
    const active = Boolean(enabled && taskId && authReady && isAuthenticated && typeof WebSocket !== "undefined");

    const user = useMemo(
        () => ({ id: userId, name: userName, color: collabColorFor(userId || "anon") }),
        [userName, userId],
    );

    const [collab, setCollab] = useState<CollabNoteHandle | null>(null);

    useEffect(() => {
        if (!active || !taskId) return;
        const handle = new CollabNoteHandle(taskId, user);
        setCollab(handle);
        return () => {
            handle.destroy();
            setCollab(null);
        };
    }, [active, taskId, user]);

    useEffect(() => {
        collab?.setPresent(present);
    }, [collab, present]);

    const snapshot = useSyncExternalStore(
        collab ? collab.subscribe : NOOP_SUB,
        collab ? collab.getSnapshot : () => EMPTY,
        () => EMPTY,
    );

    return {
        collab,
        collabUser: user,
        collabStatus: snapshot.status,
        peers: snapshot.peers,
    };
}
