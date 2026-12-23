import { CollabNoteStatus, NoteStatus } from "./NoteStatus";

/** Who else is here on a shared note, or whether a private one is saved. */
export function NoteStatusChip({
    collab,
    status,
    onAct,
    ...shared
}: {
    collab: unknown;
    status: Parameters<typeof NoteStatus>[0]["status"];
    onAct: Parameters<typeof NoteStatus>[0]["onAct"];
} & Omit<Parameters<typeof CollabNoteStatus>[0], "status"> & {
        collabStatus: Parameters<typeof CollabNoteStatus>[0]["status"];
    }) {
    const { collabStatus, ...presence } = shared;
    return collab ? (
        <CollabNoteStatus status={collabStatus} {...presence} />
    ) : (
        <NoteStatus status={status} onAct={onAct} />
    );
}
