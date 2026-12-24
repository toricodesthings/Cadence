import { useState } from "react";
import type { Editor } from "@tiptap/core";
import { ExternalLink, ListChecks } from "lucide-react";
import { useTaskNote } from "../../hooks/tasks/use-task-note";
import { useCollabNote } from "../../hooks/tasks/use-collab-note";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { useNoteRoomStore } from "../../stores/note-room-store";
import { extractActionableLines } from "../../lib/notes/markdown-transforms";
import { getNoteScopeLabel, isSeriesScopedNote } from "../../lib/notes/recurring-note-scope";
import { isFaithful } from "../../lib/notes/note-markdown";
import { NOTE_MAX_CHARS } from "@cadence/contracts/note";
import { Skeleton } from "../primitives/Skeleton";
import { Reveal } from "../shared/Reveal";
import { NoteEditor } from "./note/NoteEditor";
import { NoteToolbar } from "./note/NoteToolbar";
import { NoteLinkPopover } from "./note/NoteLinkPopover";
import { NoteSourceEditor } from "./note/NoteSourceEditor";
import { NoteStatusChip } from "./note/NoteStatusChip";
import { NoteConvertSheet } from "./note/NoteConvertSheet";
import { copyNote } from "./note/note-export";

type NoteState = ReturnType<typeof useTaskNote>;
type OpenRoom = (taskId: string, title: string) => void;

const noteScopeOf = (task: NoteState["task"]) => (task && isSeriesScopedNote(task) ? getNoteScopeLabel(task) : null);

function useInlineCollab(task: NoteState["task"], owner: NoteState["noteOwnerTask"], present: boolean) {
    const { isShared } = useTaskAccess(task ?? undefined);
    return useCollabNote(owner?.id, isShared, present);
}

function useSourceFallback(state: NoteState["state"], readOnly: boolean) {
    const [source, setSource] = useState(false);
    const [checked, setChecked] = useState(false);
    const body = state?.body ?? "";
    if (state?.loaded && !checked) {
        setChecked(true);
        if (!isFaithful(body) && !readOnly) setSource(true);
    }
    return { body, source, setSource };
}

function NoteLoading({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
    if (!failed) return <Skeleton className="h-40 w-full rounded-2xl" />;
    return (
        <p className="text-[15px] text-twilight-text-soft">
            Couldn’t load this note.{" "}
            <button
                type="button"
                onClick={onRetry}
                className="cursor-pointer text-accent-primary underline underline-offset-4"
            >
                Retry
            </button>
        </p>
    );
}

type CollabState = ReturnType<typeof useCollabNote>;

type NoteSurfaceProps = Pick<CollabState, "collab" | "collabUser" | "collabStatus" | "peers"> &
    Pick<NoteState, "task" | "status"> & {
        session: NonNullable<NoteState["session"]>;
        body: string;
        source: boolean;
        readOnly: boolean;
        onEditor: (editor: Editor | null) => void;
        onSource: () => void;
        onFocusChange: (focused: boolean) => void;
        onOpenRoom?: () => void;
        openRoom: OpenRoom;
    };

function NoteSurface({
    session,
    collab,
    collabUser,
    collabStatus,
    peers,
    task,
    status,
    body,
    source,
    readOnly,
    onEditor,
    onSource,
    onFocusChange,
    onOpenRoom,
    openRoom,
}: NoteSurfaceProps) {
    return (
        <div className="note-surface relative min-h-[240px] px-1 pb-8" data-note-inline>
            {source ? (
                <NoteSourceEditor
                    value={body}
                    onChange={(t) => session.edit(t, "inline-source")}
                    onSave={() => void session.flush()}
                />
            ) : (
                <NoteEditor
                    key={collab ? `collab:${collab.taskId}` : session.branch}
                    session={session}
                    collab={collab}
                    collabUser={collabUser}
                    viewId="inline"
                    variant="inline"
                    editable={!readOnly}
                    placeholder={readOnly ? "" : "Write your notes here…"}
                    onEditor={onEditor}
                    onSave={() => void session.flush()}
                    onUnfaithful={onSource}
                    onFocusChange={onFocusChange}
                />
            )}
            <div className="pointer-events-none absolute bottom-1 right-2 flex items-center gap-3 [&_button]:pointer-events-auto">
                <NoteStatusChip
                    collab={collab}
                    collabStatus={collabStatus}
                    peers={peers}
                    self={collabUser}
                    projectId={task?.projectId}
                    status={status}
                    onAct={(s) =>
                        s === "save-failed"
                            ? copyNote(body)
                            : s === "review" && task
                              ? (onOpenRoom?.(), openRoom(task.id, task.title))
                              : void session.flush()
                    }
                />
                {body.length > NOTE_MAX_CHARS * 0.8 && (
                    <span
                        className="text-[13px] tabular-nums text-accent-primary"
                        aria-label={`${body.length} of ${NOTE_MAX_CHARS} characters used`}
                    >
                        {body.length.toLocaleString()} / {NOTE_MAX_CHARS.toLocaleString()}
                    </span>
                )}
            </div>
        </div>
    );
}

function NoteFooter({
    lines,
    readOnly,
    scope,
    task,
    onConvert,
    onOpenRoom,
    openRoom,
}: {
    lines: number;
    readOnly: boolean;
    scope: string | null;
    task: NoteState["task"];
    onConvert: () => void;
    onOpenRoom?: () => void;
    openRoom: OpenRoom;
}) {
    return (
        <>
            {lines > 0 && !readOnly && (
                <button
                    type="button"
                    onClick={onConvert}
                    className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[1.15rem] bg-accent-primary/10 px-4 text-xs font-medium text-accent-primary transition-colors hover:bg-accent-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                >
                    <ListChecks size={14} aria-hidden="true" />
                    Turn {lines} line{lines === 1 ? "" : "s"} into subtasks
                </button>
            )}
            {readOnly ? null : (
                <button
                    type="button"
                    onClick={() => {
                        if (!task) return;
                        onOpenRoom?.();
                        openRoom(task.id, task.title);
                    }}
                    className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[1.15rem] border border-twilight-border/35 bg-wash/[0.025] px-4 text-xs font-medium text-twilight-text-soft transition-colors hover:bg-wash/[0.05] hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
                >
                    <ExternalLink size={14} aria-hidden="true" />
                    Open writing room
                </button>
            )}
            {scope && (
                <span className="w-fit rounded-md bg-moonlit/10 px-1.5 py-0.5 text-[11px] font-medium text-moonlit">
                    {scope}
                </span>
            )}
        </>
    );
}

export function TaskNoteInline({
    taskId,
    onOpenRoom,
    readOnly = false,
    present = true,
}: {
    taskId: string;
    onOpenRoom?: () => void;
    readOnly?: boolean;
    present?: boolean;
}) {
    const { task, noteOwnerTask, session, state, status, isLoading, loadFailed } = useTaskNote(taskId);
    const { collab, collabUser, collabStatus, peers } = useInlineCollab(task, noteOwnerTask, present);
    const openRoom = useNoteRoomStore((s) => s.open);
    const [editor, setEditor] = useState<Editor | null>(null);
    const [focused, setFocused] = useState(false);
    const [linkOpen, setLinkOpen] = useState(false);
    const [convertOpen, setConvertOpen] = useState(false);
    const { body, source, setSource } = useSourceFallback(state, readOnly);

    const trackFocus = (next: boolean) => {
        if (next) return setFocused(true);
        requestAnimationFrame(() => {
            if (!document.activeElement?.closest("[role=toolbar],[role=listbox],[role=menu],[data-note-inline]"))
                setFocused(false);
        });
    };

    const scope = noteScopeOf(task);
    const lines = extractActionableLines(body).length;

    return (
        <div className="flex shrink-0 flex-col gap-3">
            {isLoading || !session || !state ? (
                <NoteLoading failed={loadFailed} onRetry={() => session && void session.load()} />
            ) : (
                <>
                    <NoteSurface
                        session={session}
                        collab={collab}
                        collabUser={collabUser}
                        collabStatus={collabStatus}
                        peers={peers}
                        task={task}
                        status={status}
                        body={body}
                        source={source}
                        readOnly={readOnly}
                        onEditor={setEditor}
                        onSource={() => setSource(true)}
                        onFocusChange={trackFocus}
                        onOpenRoom={onOpenRoom}
                        openRoom={openRoom}
                    />
                    <Reveal open={focused && !source}>
                        <NoteToolbar editor={editor} onLink={() => setLinkOpen(true)} more={null} />
                    </Reveal>
                    {editor && <NoteLinkPopover editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />}
                    <NoteFooter
                        lines={lines}
                        readOnly={readOnly}
                        scope={scope}
                        task={task}
                        onConvert={() => setConvertOpen(true)}
                        onOpenRoom={onOpenRoom}
                        openRoom={openRoom}
                    />
                    {task && (
                        <NoteConvertSheet
                            open={convertOpen}
                            onClose={() => setConvertOpen(false)}
                            taskId={task.id}
                            taskTitle={task.title}
                            body={body}
                            seriesNote={!!scope}
                        />
                    )}
                </>
            )}
        </div>
    );
}
