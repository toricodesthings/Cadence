import type { NoteSession } from "./note-session";

interface Entry {
    session: NoteSession;
    users: number;
    timer?: ReturnType<typeof setTimeout>;
}

export const sessions = new Map<string, Entry>();

export function drop(key: string, entry: Entry, keepDraft = true) {
    clearTimeout(entry.timer);
    if (keepDraft) void entry.session.persist();
    entry.session.dispose();
    sessions.delete(key);
}

export function discardNoteSessions() {
    for (const [key, entry] of sessions) drop(key, entry, false);
}

export async function flushNoteSessions(): Promise<boolean> {
    const results = await Promise.all([...sessions.values()].map((e) => e.session.flush()));
    return results.every((r) => r !== "failed");
}

export function checkpointNoteSessions() {
    for (const e of sessions.values()) e.session.checkpoint();
}

export function unsyncedNoteCount(): number {
    return [...sessions.values()].filter((e) => e.session.hasUnsavedWork).length;
}
