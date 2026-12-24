import { useCallback, useEffect, useRef, useState } from "react";
import { useDeviceFlag } from "../../hooks/ui/use-device-flag";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronLeft, LoaderCircle, ListTree, Pencil, Plus, X, Type } from "lucide-react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { toast } from "sonner";
import { useNoteRoomStore } from "../../stores/note-room-store";
import { useTaskNote } from "../../hooks/tasks/use-task-note";
import { useCollabNote } from "../../hooks/tasks/use-collab-note";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useKeyboardInset } from "../../hooks/ui/use-keyboard-inset";
import { useReducedMotionSetting } from "../../hooks/ui/use-reduced-motion";
import { getNoteScopeLabel, isSeriesScopedNote } from "../../lib/notes/recurring-note-scope";
import { extractNoteOutline, findHeading, currentHeadingId, type NoteHeading } from "../../lib/notes/note-outline";
import { docText, isFaithful, markdownToDoc } from "../../lib/notes/note-markdown";
import { NOTE_MAX_CHARS } from "@cadence/contracts/note";
import { countWords } from "@cadence/domain/notes";
import type { NoteStatus as Status } from "../../lib/notes/note-session";
import { ImmersiveDetailLayout } from "../shared/ImmersiveDetailLayout";
import { PageHeader, PAGE_HEADER_SURFACE } from "../layout/PageHeader";
import { UtilitySheet } from "../shared/UtilitySheet";
import { Reveal } from "../shared/Reveal";
import { Button } from "../primitives/Button";
import { Tip } from "../primitives/Tooltip";
import * as AlertDialog from "../primitives/AlertDialog";
import { cn } from "../../lib/utils";
import { NoteEditor } from "./note/NoteEditor";
import { NoteToolbar, ToolButton } from "./note/NoteToolbar";
import { NoteMoreMenu } from "./note/NoteMoreMenu";
import { NoteStatusChip } from "./note/NoteStatusChip";
import { NoteFindBar } from "./note/NoteFindBar";
import { NoteOutline } from "./note/NoteOutline";
import { NoteSourceEditor } from "./note/NoteSourceEditor";
import { NoteConvertSheet } from "./note/NoteConvertSheet";
import { NoteConflictSheet } from "./note/NoteConflictSheet";
import { NoteQuickStrip, NotePhonePanel } from "./note/NotePhoneChrome";
import { NoteLinkPopover } from "./note/NoteLinkPopover";
import { copyNote, downloadMarkdown } from "./note/note-export";
import { runNoteCommand, getNoteCommand, type NoteCommandId } from "./note/note-commands";
import { useNoteToolbarState } from "./note/use-note-toolbar-state";

const OUTLINE_PREF = "cadence-note-outline";

function useRoomNote(taskId: string, taskTitle: string) {
    const note = useTaskNote(taskId);
    const { task, noteOwnerTask, state } = note;
    const { isShared, canEdit } = useTaskAccess(task ?? undefined);
    const sharing = useCollabNote(noteOwnerTask?.id, isShared);
    return {
        note,
        canEdit,
        sharing,
        title: task?.title ?? taskTitle,
        scope: task && isSeriesScopedNote(task) ? getNoteScopeLabel(task) : null,
        body: state?.body ?? "",
    };
}

function useCrossfade() {
    const fade = useReducedMotionSetting() ? 0 : 0.15;
    return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: fade },
    };
}

type PanelKind = "format" | "insert" | null;

function usePanelInset(phone: boolean, panel: PanelKind) {
    const { inset, last } = useKeyboardInset(phone);
    const panelHeight = Math.min(Math.max(last.current || 320, 280), Math.round(window.innerHeight / 2));
    const phoneInset = panel ? panelHeight : inset;
    return { panelHeight, effectiveInset: phone ? phoneInset : 0 };
}

type NoteState = ReturnType<typeof useTaskNote>;

function useNoteOutline(editor: Editor | null) {
    const outlineCache = useRef(new WeakMap<object, NoteHeading[]>());
    return (
        useEditorState({
            editor,
            selector: ({ editor: e }) => {
                if (!e) return { headings: [] as NoteHeading[], current: null as string | null };
                let headings = outlineCache.current.get(e.state.doc);
                if (!headings) outlineCache.current.set(e.state.doc, (headings = extractNoteOutline(e.state.doc)));
                return { headings, current: currentHeadingId(headings, e.state.selection.from) };
            },
            equalityFn: (a, b) =>
                !!b &&
                a.current === b.current &&
                a.headings.length === b.headings.length &&
                a.headings.every((h, i) => h.id === b.headings[i].id && h.pos === b.headings[i].pos),
        }) ?? { headings: [], current: null }
    );
}

type Notice = { tone: "failed" | "info"; text: string; action: string | undefined; run: (() => unknown) | undefined };

type NoticeInput = {
    state: NoteState["state"];
    status: Status;
    body: string;
    title: string;
    sourceMode: boolean;
    onReview: () => void;
    onCopy: () => void;
    onRestore: () => unknown;
};

function failureNotice(state: NonNullable<NoteState["state"]>, input: NoticeInput): Notice | null {
    const { status, body, title, onReview, onCopy } = input;
    if (status === "review")
        return { tone: "failed", text: "This note changed somewhere else.", action: "Review", run: onReview };
    if (body.length > NOTE_MAX_CHARS)
        return {
            tone: "failed",
            text: `Over ${NOTE_MAX_CHARS.toLocaleString()} characters. It isn’t saving. Shorten it or copy it.`,
            action: "Copy note",
            run: onCopy,
        };
    if (status === "save-failed")
        return { tone: "failed", text: "Couldn’t save this device or Cadence.", action: "Copy note", run: onCopy };
    if (state.problem === "deleted")
        return {
            tone: "failed",
            text: "This task was deleted. Your text is kept here.",
            action: "Download",
            run: () => downloadMarkdown(body, title),
        };
    if (state.problem === "auth")
        return { tone: "failed", text: "Sign in again to keep saving.", action: undefined, run: undefined };
    return null;
}

function infoNotice(state: NonNullable<NoteState["state"]>, input: NoticeInput): Notice | null {
    const { body, sourceMode, onRestore } = input;
    if (state.recovery)
        return { tone: "info", text: "A version you set aside is kept.", action: "Restore", run: onRestore };
    if (body.length > NOTE_MAX_CHARS * 0.9)
        return {
            tone: "info",
            text: `${body.length.toLocaleString()} of ${NOTE_MAX_CHARS.toLocaleString()} characters used.`,
            action: undefined,
            run: undefined,
        };
    if (sourceMode && !isFaithful(body))
        return {
            tone: "info",
            text: "This note has formatting the visual editor can’t keep, so it’s shown as Markdown.",
            action: undefined,
            run: undefined,
        };
    return null;
}

function noteAttention(input: NoticeInput) {
    const { state } = input;
    if (!state?.loaded) return null;
    return failureNotice(state, input) ?? infoNotice(state, input);
}

function statusChipOf(note: NoteState, sharing: ReturnType<typeof useCollabNote>, onAct: (status: Status) => void) {
    return (
        <NoteStatusChip
            collab={sharing.collab}
            collabStatus={sharing.collabStatus}
            peers={sharing.peers}
            self={sharing.collabUser}
            projectId={note.task?.projectId}
            status={note.status}
            onAct={onAct}
        />
    );
}

function attentionChipOf(attention: Notice) {
    return (
        <div className={cn("note-attention", attention.tone === "failed" && "note-attention--failed")} role="status">
            <span className="min-w-0 truncate">{attention.text}</span>
            {attention.action && (
                <button type="button" onClick={attention.run} className="note-attention__action shrink-0">
                    {attention.action}
                </button>
            )}
        </div>
    );
}

type RoomSurfaceProps = Pick<ReturnType<typeof useCollabNote>, "collab" | "collabUser"> & {
    note: NoteState;
    sourceMode: boolean;
    body: string;
    canEdit: boolean;
    phone: boolean;
    tablet: boolean;
    scrollPending: boolean;
    inset: number;
    saveNow: () => Promise<unknown>;
    onEditor: (editor: Editor | null) => void;
    onFind: () => void;
    onUnfaithful: () => void;
    onStartEditing: (pos: number | null) => void;
    onTouchFocus: () => void;
};

function RoomSurface(props: RoomSurfaceProps) {
    const { note, sourceMode, canEdit, saveNow } = props;
    const { session } = note;
    if (note.isLoading || !session || !note.state) return <RoomLoading session={session} failed={note.loadFailed} />;
    if (sourceMode) {
        return (
            <NoteSourceEditor
                value={props.body}
                readOnly={!canEdit}
                onChange={(text) => {
                    if (canEdit) session.edit(text, "source");
                }}
                onSave={() => {
                    if (canEdit) void saveNow();
                }}
            />
        );
    }
    return <RoomEditor {...props} session={session} />;
}

function RoomLoading({ session, failed }: { session: NoteState["session"]; failed: boolean }) {
    if (failed) {
        return (
            <div className="flex flex-col items-start gap-3 py-8">
                <p className="text-[15px] text-twilight-text-soft">Couldn’t load this note. Nothing was changed.</p>
                <Button variant="secondary" size="md" onClick={() => session && void session.load()}>
                    Retry
                </Button>
            </div>
        );
    }
    return (
        <div className="space-y-3 py-6" aria-busy="true" aria-label="Loading note">
            <div className="h-4 w-2/3 rounded-lg bg-twilight-surface/60" />
            <div className="h-4 w-full rounded-lg bg-twilight-surface/60" />
            <div className="h-4 w-5/6 rounded-lg bg-twilight-surface/60" />
        </div>
    );
}

function RoomEditor({
    session,
    collab,
    collabUser,
    canEdit,
    phone,
    tablet,
    scrollPending,
    inset,
    saveNow,
    onEditor,
    onFind,
    onUnfaithful,
    onStartEditing,
    onTouchFocus,
}: RoomSurfaceProps & { session: NonNullable<NoteState["session"]> }) {
    const desk = canEdit && !phone;
    return (
        <NoteEditor
            key={collab ? `collab:${collab.taskId}` : session.branch}
            session={session}
            collab={collab}
            collabUser={collabUser}
            viewId="room"
            variant="room"
            editable={canEdit}
            placeholder={canEdit ? "Start writing…" : "No notes yet"}
            commandHint={desk}
            autoFocus={desk && !tablet && !scrollPending}
            onEditor={onEditor}
            onSave={() => {
                if (canEdit) void saveNow();
            }}
            onFind={onFind}
            onUnfaithful={onUnfaithful}
            onRequestEdit={canEdit ? onStartEditing : undefined}
            onFocusChange={(focused) => {
                if (focused && (phone || tablet)) onTouchFocus();
            }}
            slashBottomInset={phone ? inset + 72 : 0}
        />
    );
}

type OpenState = [boolean, (open: boolean) => void];

type RoomSheetsProps = {
    note: NoteState;
    body: string;
    title: string;
    taskId: string;
    seriesNote: boolean;
    review: OpenState;
    convert: OpenState;
    outline: OpenState;
    recovery: OpenState;
    outlineState: { headings: NoteHeading[]; current: string | null };
    onJump: (heading: NoteHeading) => void;
    saveNow: () => Promise<unknown>;
    onClose: () => void;
};

function RoomSheets({
    note: { session, state },
    body,
    title,
    taskId,
    seriesNote,
    review: [reviewOpen, setReviewOpen],
    convert: [convertOpen, setConvertOpen],
    outline: [outlineSheet, setOutlineSheet],
    recovery: [recoveryOpen, setRecoveryOpen],
    outlineState,
    onJump,
    saveNow,
    onClose,
}: RoomSheetsProps) {
    const conflict = state?.conflict;
    return (
        <>
            {conflict && (
                <NoteConflictSheet
                    open={reviewOpen}
                    onClose={() => setReviewOpen(false)}
                    mine={body}
                    latest={conflict.remote}
                    taskTitle={title}
                    layer="room"
                    onUseMine={() => {
                        void session?.useMine();
                        setReviewOpen(false);
                    }}
                    onUseLatest={() => {
                        void session?.useLatest();
                        setReviewOpen(false);
                    }}
                />
            )}
            <NoteConvertSheet
                open={convertOpen}
                onClose={() => setConvertOpen(false)}
                taskId={taskId}
                taskTitle={title}
                body={body}
                seriesNote={seriesNote}
                layer="room"
            />
            <UtilitySheet
                title="Outline"
                open={outlineSheet}
                onClose={() => setOutlineSheet(false)}
                fit
                layer="room"
                flush
            >
                <NoteOutline
                    headings={outlineState.headings}
                    currentId={outlineState.current}
                    onJump={(h) => {
                        setOutlineSheet(false);
                        onJump(h);
                    }}
                />
            </UtilitySheet>
            <AlertDialog.Root open={recoveryOpen} onOpenChange={setRecoveryOpen}>
                <AlertDialog.Content>
                    <AlertDialog.Header>
                        <AlertDialog.Title>This note isn’t saved anywhere yet</AlertDialog.Title>
                        <AlertDialog.Description>
                            Neither this device nor Cadence has your latest text. Retry, or copy it so it isn’t lost.
                        </AlertDialog.Description>
                    </AlertDialog.Header>
                    <AlertDialog.Footer>
                        <Button
                            variant="ghost"
                            size="md"
                            onClick={() => {
                                setRecoveryOpen(false);
                                onClose();
                            }}
                        >
                            Close anyway
                        </Button>
                        <Button variant="secondary" size="md" onClick={() => copyNote(body)}>
                            Copy note
                        </Button>
                        <Button
                            size="md"
                            onClick={() => {
                                setRecoveryOpen(false);
                                void saveNow();
                            }}
                        >
                            Retry
                        </Button>
                    </AlertDialog.Footer>
                </AlertDialog.Content>
            </AlertDialog.Root>
        </>
    );
}

type PhoneNoteHeaderProps = {
    editing: boolean;
    finishing: boolean;
    crossfade: ReturnType<typeof useCrossfade>;
    editor: Editor | null;
    statusChip: React.ReactNode;
    more: React.ReactNode;
    onDone: () => void;
    onBack: () => void;
    onPanel: (panel: PanelKind) => void;
};

function PhoneNoteHeader({
    editing,
    finishing,
    crossfade,
    editor,
    statusChip,
    more,
    onDone,
    onBack,
    onPanel,
}: PhoneNoteHeaderProps) {
    return (
        <header className={`${PAGE_HEADER_SURFACE} safe-header-top px-4 pb-2`}>
            <div className="relative flex min-h-[52px] items-center gap-1">
                <div className="relative flex shrink-0 items-center">
                    <AnimatePresence mode="popLayout" initial={false}>
                        {editing ? (
                            <motion.div key="done" {...crossfade}>
                                <button
                                    type="button"
                                    onClick={onDone}
                                    disabled={finishing}
                                    aria-label="Done"
                                    className="surface-control surface-control-accent inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-twilight-border/40 px-3 text-[15px] font-medium text-accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50 min-[360px]:px-4"
                                >
                                    {finishing ? (
                                        <LoaderCircle
                                            size={18}
                                            className="motion-safe:animate-spin"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Check size={18} aria-hidden="true" />
                                    )}
                                    <span className="max-[359px]:sr-only">Done</span>
                                </button>
                            </motion.div>
                        ) : (
                            <motion.div key="back" {...crossfade} className="header-glass -ml-1 flex">
                                <Tip label="Close note">
                                    <button type="button" onClick={onBack} aria-label="Close note">
                                        <ChevronLeft size={22} aria-hidden="true" />
                                    </button>
                                </Tip>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
                <div className="flex min-w-0 flex-1 justify-center">{!editing && statusChip}</div>
                <div className="flex shrink-0 items-center gap-1">
                    {editing && (
                        <>
                            <PhoneUndoRedo editor={editor} />
                            <div className="header-glass flex items-center gap-1">
                                <Tip label="Insert">
                                    <button
                                        type="button"
                                        aria-label="Insert"
                                        className="inline-flex size-11 items-center justify-center"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => {
                                            editor?.commands.blur();
                                            onPanel("insert");
                                        }}
                                    >
                                        <Plus size={20} aria-hidden="true" />
                                    </button>
                                </Tip>
                                <Tip label="Format">
                                    <button
                                        type="button"
                                        aria-label="Format"
                                        className="inline-flex size-11 items-center justify-center"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => {
                                            editor?.commands.blur();
                                            onPanel("format");
                                        }}
                                    >
                                        <Type size={20} aria-hidden="true" />
                                    </button>
                                </Tip>
                            </div>
                        </>
                    )}
                    <div className="header-glass flex items-center">{more}</div>
                </div>
            </div>
        </header>
    );
}

const quickStripBottom = (inset: number) =>
    `calc(var(--keyboard-inset) + ${inset ? "0.5rem" : "max(0.5rem, env(safe-area-inset-bottom))"})`;

type PhoneDockProps = {
    editing: boolean;
    sourceMode: boolean;
    note: NoteState;
    panel: PanelKind;
    panelHeight: number;
    inset: number;
    editor: Editor | null;
    onWrite: () => void;
    onPanel: (panel: PanelKind) => void;
    onLink: () => void;
    onSubtasks: () => void;
};

function PhoneDock({
    editing,
    sourceMode,
    note,
    panel,
    panelHeight,
    inset,
    editor,
    onWrite,
    onPanel,
    onLink,
    onSubtasks,
}: PhoneDockProps) {
    return (
        <>
            {!editing && !sourceMode && note.session && note.state?.loaded && (
                <div className="layer-floating-bar mobile-floating-action pointer-events-none fixed bottom-5 right-4 flex">
                    <Tip label="Write">
                        <button
                            type="button"
                            aria-label="Write"
                            onClick={onWrite}
                            className="pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full accent-fill press"
                        >
                            <Pencil size={20} aria-hidden="true" />
                        </button>
                    </Tip>
                </div>
            )}
            {editing && !panel && !sourceMode && (
                <NoteQuickStrip
                    editor={editor}
                    bottom={quickStripBottom(inset)}
                    onSlash={() => editor && runSlash(editor)}
                />
            )}
            {panel && (
                <NotePhonePanel
                    kind={panel}
                    height={panelHeight}
                    editor={editor}
                    onKeyboard={() => {
                        onPanel(null);
                        editor?.commands.focus();
                    }}
                    onLink={() => {
                        onPanel(null);
                        editor?.commands.focus();
                        onLink();
                    }}
                    onSubtasks={() => {
                        onPanel(null);
                        onSubtasks();
                    }}
                />
            )}
        </>
    );
}

function DeskActions({
    showDone,
    finishing,
    statusChip,
    desktop,
    outlineRail,
    onDone,
    onToggleOutline,
    onClose,
}: {
    showDone: boolean;
    finishing: boolean;
    statusChip: React.ReactNode;
    desktop: boolean;
    outlineRail: boolean;
    onDone: () => void;
    onToggleOutline: () => void;
    onClose: () => void;
}) {
    const railLabel = outlineRail ? "Hide outline" : "Show outline";
    return (
        <>
            {showDone && (
                <Button variant="secondary" size="md" onClick={onDone} disabled={finishing} aria-label="Done">
                    <Check size={16} aria-hidden="true" />
                    Done
                </Button>
            )}
            {statusChip}
            <ToolButton
                label={desktop ? railLabel : "Outline"}
                pressed={desktop ? outlineRail : undefined}
                onClick={onToggleOutline}
            >
                <ListTree size={18} aria-hidden="true" />
            </ToolButton>
            <ToolButton label="Close note" onClick={onClose}>
                <X size={18} aria-hidden="true" />
            </ToolButton>
        </>
    );
}

function PhoneBody({
    inset,
    attentionChip,
    findBar,
    title,
    scope,
    surface,
    children,
}: {
    inset: number;
    attentionChip: React.ReactNode;
    findBar: React.ReactNode;
    title: string;
    scope: string | null;
    surface: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <div className="relative flex h-full min-h-0 flex-col" style={{ ["--keyboard-inset" as string]: `${inset}px` }}>
            {attentionChip && <div className="px-4 pb-2">{attentionChip}</div>}
            {findBar}
            <div
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2"
                style={{
                    paddingBottom: "calc(var(--keyboard-inset) + 6rem + env(safe-area-inset-bottom))",
                    scrollPaddingBottom: "calc(var(--keyboard-inset) + 5.5rem)",
                }}
            >
                <h1 className="mb-1 font-display text-[28px] font-semibold leading-tight tracking-tight text-twilight-text">
                    {title}
                </h1>
                {scope && (
                    <span className="mb-4 inline-flex rounded-full bg-moonlit/10 px-2.5 py-1 text-[12px] font-medium text-moonlit">
                        {scope}
                    </span>
                )}
                <div className="note-surface mt-3">{surface}</div>
            </div>
            {children}
        </div>
    );
}

function DeskBody({
    toolbar,
    attentionChip,
    findBar,
    surface,
    words,
    railOpen,
    outlineState,
    onJump,
}: {
    toolbar: React.ReactNode;
    attentionChip: React.ReactNode;
    findBar: React.ReactNode;
    surface: React.ReactNode;
    words: number;
    railOpen: boolean;
    outlineState: { headings: NoteHeading[]; current: string | null };
    onJump: (heading: NoteHeading) => void;
}) {
    return (
        <div className="flex h-full min-h-0">
            <div className="flex min-w-0 flex-1 flex-col">
                <div className="shrink-0 px-4 py-2 sm:px-8">{toolbar}</div>
                {attentionChip && <div className="shrink-0 px-4 pb-2 sm:px-8">{attentionChip}</div>}
                {findBar}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth [scroll-padding-top:1rem] motion-reduce:scroll-auto">
                    <div className="note-surface mx-auto w-full max-w-[44rem] px-6 py-8 sm:px-10">{surface}</div>
                </div>
                <footer className="flex shrink-0 items-center gap-4 px-6 py-2 sm:px-10">
                    <WordCount words={words} />
                </footer>
            </div>
            <Reveal open={railOpen} className="!h-auto border-l border-twilight-border/40">
                <aside className="h-full w-60 overflow-y-auto" aria-label="Outline">
                    <NoteOutline
                        headings={outlineState.headings}
                        currentId={outlineState.current}
                        onJump={(h) => onJump(h)}
                    />
                </aside>
            </Reveal>
        </div>
    );
}

function WordCount({ words }: { words: number }) {
    return (
        <span className="text-[13px] text-twilight-text-muted">
            {words.toLocaleString()} word{words === 1 ? "" : "s"}
        </span>
    );
}

export function TaskNoteRoom() {
    const { taskId, taskTitle, close } = useNoteRoomStore();
    const reduced = useReducedMotionSetting();
    return (
        <AnimatePresence>
            {taskId !== null && (
                <motion.div
                    key="note-room"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.2 }}
                    className="layer-fullscreen-surface fixed inset-0"
                >
                    <NoteRoomInner taskId={taskId} taskTitle={taskTitle} onClose={close} />
                </motion.div>
            )}
        </AnimatePresence>
    );
}

function NoteRoomInner({ taskId, taskTitle, onClose }: { taskId: string; taskTitle: string; onClose: () => void }) {
    const { note, canEdit, sharing, title, scope, body } = useRoomNote(taskId, taskTitle);
    const { session, state, status } = note;
    const { collab, collabUser } = sharing;
    const shell = useShellMode();
    const phone = shell.isPhone;
    const crossfade = useCrossfade();
    const scrollToHeading = useNoteRoomStore((s) => s.scrollToHeading);
    const clearScrollTarget = useNoteRoomStore((s) => s.clearScrollTarget);

    const [editor, setEditor] = useState<Editor | null>(null);
    const [sourceMode, setSourceMode] = useState(false);
    const [findOpen, setFindOpen] = useState(false);
    const [outlineRail, setOutlineRail] = useDeviceFlag(OUTLINE_PREF);
    const [outlineSheet, setOutlineSheet] = useState(false);
    const [convertOpen, setConvertOpen] = useState(false);
    const [reviewOpen, setReviewOpen] = useState(false);
    const [linkOpen, setLinkOpen] = useState(false);
    const [recoveryOpen, setRecoveryOpen] = useState(false);
    const [editing, setEditing] = useState(false);
    const [panel, setPanel] = useState<PanelKind>(null);
    const [finishing, setFinishing] = useState(false);
    const [words, setWords] = useState(0);
    const lastPos = useRef<number | null>(null);
    const opener = useRef<HTMLElement | null>(null);
    const checkedFidelity = useRef(false);

    useEffect(() => {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return () => opener.current?.focus?.();
    }, []);

    useEffect(() => {
        if (!state?.loaded || checkedFidelity.current) return;
        checkedFidelity.current = true;
        if (!isFaithful(state.body)) setSourceMode(true);
    }, [state?.loaded, state?.body]);

    const { panelHeight, effectiveInset } = usePanelInset(phone, panel);

    useEffect(() => {
        const id = setTimeout(() => {
            setWords(
                countWords(
                    editor && !sourceMode
                        ? editor.state.doc.textBetween(0, editor.state.doc.content.size, " ", " ")
                        : docText(markdownToDoc(body)),
                ),
            );
        }, 250);
        return () => clearTimeout(id);
    }, [editor, body, sourceMode]);

    const outlineState = useNoteOutline(editor);

    const jumpTo = useCallback(
        (heading: NoteHeading, focus = true) => {
            if (!editor) return;
            const chain = editor.chain();
            if (focus) chain.focus();
            chain.setTextSelection(heading.pos + 1).run();
            const dom = editor.view.domAtPos(heading.pos + 1).node;
            (dom instanceof Element ? dom : dom.parentElement)?.scrollIntoView({ block: "start", behavior: "auto" });
        },
        [editor],
    );

    useEffect(() => {
        if (!scrollToHeading || !editor || sourceMode) return;
        const heading = findHeading(outlineState.headings, scrollToHeading);
        if (heading) jumpTo(heading, !phone);
        clearScrollTarget();
    }, [scrollToHeading, editor, sourceMode, outlineState.headings, jumpTo, phone, clearScrollTarget]);

    const requestClose = useCallback(async () => {
        if (!session) return onClose();
        const safe = await session.persist();
        if (safe) {
            session.checkpoint();
            onClose();
        } else {
            setRecoveryOpen(true);
        }
    }, [onClose, session]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
            e.preventDefault();
            void requestClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [requestClose]);

    const saveNow = useCallback(async () => {
        if (!session) return "failed" as const;
        return session.flush();
    }, [session]);

    const done = useCallback(async () => {
        if (!session) return;
        setFinishing(true);
        const result = await saveNow();
        setFinishing(false);
        if (result === "failed") {
            setRecoveryOpen(true);
            return;
        }
        lastPos.current = editor?.state.selection.from ?? null;
        editor?.commands.blur();
        setPanel(null);
        setEditing(false);
    }, [editor, saveNow, session]);

    const onStatusAct = useCallback(
        (s: Status) => {
            if (s === "review") setReviewOpen(true);
            else if (s === "save-failed") copyNote(body, "Note copied", "Couldn’t copy. Select the text instead.");
            else void saveNow();
        },
        [body, saveNow],
    );

    const onAction = useCallback(
        (id: NoteCommandId) => {
            switch (id) {
                case "find":
                    setFindOpen(true);
                    break;
                case "outline":
                    setOutlineSheet(true);
                    break;
                case "convert-subtasks":
                    setConvertOpen(true);
                    break;
                case "copy-markdown":
                    copyNote(body, "Markdown copied", "Couldn’t copy. Use Download instead.");
                    break;
                case "download-markdown":
                    downloadMarkdown(body, title);
                    break;
                case "edit-markdown":
                    if (sourceMode) {
                        if (isFaithful(body)) setSourceMode(false);
                        else
                            toast.message(
                                "This note has formatting the visual editor can’t keep, so it stays as Markdown.",
                            );
                    } else setSourceMode(true);
                    break;
                default:
                    if (editor) runNoteCommand(editor, id);
            }
        },
        [body, editor, sourceMode, title],
    );
    const onRunCommand = useCallback((id: NoteCommandId) => editor && runNoteCommand(editor, id), [editor]);

    const toggleOutline = () => {
        if (shell.isDesktop) {
            setOutlineRail(!outlineRail);
        } else setOutlineSheet(true);
    };

    const startEditing = useCallback(
        (pos: number | null) => {
            if (!canEdit || !editor) return;
            setEditing(true);
            editor
                .chain()
                .focus(pos ?? lastPos.current ?? "end")
                .run();
        },
        [canEdit, editor],
    );

    const more = (
        <NoteMoreMenu
            editor={editor}
            compactToolbar={phone}
            wordCount={words}
            body={body}
            sourceMode={sourceMode}
            onAction={onAction}
            onRunCommand={onRunCommand}
        />
    );

    const attention = noteAttention({
        state,
        status,
        body,
        title,
        sourceMode,
        onReview: () => setReviewOpen(true),
        onCopy: () => onStatusAct("save-failed"),
        onRestore: () => session?.restoreRecovery(),
    });
    const attentionChip = attention && attentionChipOf(attention);

    const editorSurface = (
        <RoomSurface
            note={note}
            sourceMode={sourceMode}
            body={body}
            canEdit={canEdit}
            collab={collab}
            collabUser={collabUser}
            phone={phone}
            tablet={shell.isTablet}
            scrollPending={!!scrollToHeading}
            inset={effectiveInset}
            saveNow={saveNow}
            onEditor={setEditor}
            onFind={() => setFindOpen(true)}
            onUnfaithful={() => setSourceMode(true)}
            onStartEditing={startEditing}
            onTouchFocus={() => {
                setEditing(true);
                setPanel(null);
            }}
        />
    );

    const statusChip = statusChipOf(note, sharing, onStatusAct);
    const findBar = (className: string, barClass?: string) =>
        findOpen &&
        editor &&
        !sourceMode && (
            <div className={className}>
                <NoteFindBar editor={editor} onClose={() => setFindOpen(false)} className={barClass} />
            </div>
        );
    const linkPopover = editor && <NoteLinkPopover editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />;

    const sheets = (
        <RoomSheets
            note={note}
            body={body}
            title={title}
            taskId={taskId}
            seriesNote={!!scope}
            review={[reviewOpen, setReviewOpen]}
            convert={[convertOpen, setConvertOpen]}
            outline={[outlineSheet, setOutlineSheet]}
            recovery={[recoveryOpen, setRecoveryOpen]}
            outlineState={outlineState}
            onJump={(h) => jumpTo(h, !phone)}
            saveNow={saveNow}
            onClose={onClose}
        />
    );

    if (phone) {
        return (
            <ImmersiveDetailLayout
                mode="focus"
                className="note-room"
                header={
                    <PhoneNoteHeader
                        editing={editing}
                        finishing={finishing}
                        crossfade={crossfade}
                        editor={editor}
                        statusChip={statusChip}
                        more={more}
                        onDone={() => void done()}
                        onBack={() => void requestClose()}
                        onPanel={setPanel}
                    />
                }
            >
                <PhoneBody
                    inset={effectiveInset}
                    attentionChip={attentionChip}
                    findBar={findBar("px-3 pb-2")}
                    title={title}
                    scope={scope}
                    surface={editorSurface}
                >
                    <PhoneDock
                        editing={editing}
                        sourceMode={sourceMode}
                        note={note}
                        panel={panel}
                        panelHeight={panelHeight}
                        inset={effectiveInset}
                        editor={editor}
                        onWrite={() => startEditing(null)}
                        onPanel={setPanel}
                        onLink={() => setLinkOpen(true)}
                        onSubtasks={() => setConvertOpen(true)}
                    />
                    {linkPopover}
                </PhoneBody>
                {sheets}
            </ImmersiveDetailLayout>
        );
    }

    return (
        <ImmersiveDetailLayout
            mode="focus"
            className="note-room"
            header={
                <PageHeader
                    title={title}
                    meta={scope ?? undefined}
                    actions={
                        <DeskActions
                            showDone={editing && shell.isTablet}
                            finishing={finishing}
                            statusChip={statusChip}
                            desktop={shell.isDesktop}
                            outlineRail={outlineRail}
                            onDone={() => void done()}
                            onToggleOutline={toggleOutline}
                            onClose={() => void requestClose()}
                        />
                    }
                />
            }
        >
            <DeskBody
                toolbar={
                    !sourceMode ? (
                        <NoteToolbar editor={editor} onLink={() => setLinkOpen(true)} more={more} />
                    ) : (
                        <div className="flex justify-end">{more}</div>
                    )
                }
                attentionChip={attentionChip}
                findBar={findBar("shrink-0 px-4 pb-2 sm:px-8", "max-w-xl")}
                surface={editorSurface}
                words={words}
                railOpen={outlineRail && shell.isDesktop}
                outlineState={outlineState}
                onJump={jumpTo}
            />
            {linkPopover}
            {sheets}
        </ImmersiveDetailLayout>
    );
}

function runSlash(editor: Editor) {
    const { $from } = editor.state.selection;
    const chain = editor.chain().focus();
    if ($from.parent.textContent.length > 0) chain.createParagraphNear();
    chain.insertContent("/").run();
}

function PhoneUndoRedo({ editor }: { editor: Editor | null }) {
    const s = useNoteToolbarState(editor);
    const Undo = getNoteCommand("undo").icon;
    const Redo = getNoteCommand("redo").icon;
    return (
        <div role="toolbar" aria-label="Undo and redo" className="glass-surface flex items-center rounded-full">
            <Tip label="Undo">
                <button
                    type="button"
                    aria-label="Undo"
                    disabled={!s.canUndo}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => editor && runNoteCommand(editor, "undo")}
                    className="inline-flex size-11 items-center justify-center rounded-full text-twilight-text-soft disabled:opacity-40"
                >
                    <Undo size={18} aria-hidden="true" />
                </button>
            </Tip>
            <Tip label="Redo">
                <button
                    type="button"
                    aria-label="Redo"
                    disabled={!s.canRedo}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => editor && runNoteCommand(editor, "redo")}
                    className="inline-flex size-11 items-center justify-center rounded-full text-twilight-text-soft disabled:opacity-40"
                >
                    <Redo size={18} aria-hidden="true" />
                </button>
            </Tip>
        </div>
    );
}
