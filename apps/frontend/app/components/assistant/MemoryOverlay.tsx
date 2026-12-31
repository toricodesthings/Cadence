import { radioProps } from "../../lib/utils/radio-keys";
import { OverlayPanel } from "./OverlayPanel";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Search, SendHorizontal } from "lucide-react";
import { formatInZone } from "@cadence/domain/time";
import type { MemoryFact, MemoryKind, MemoryMode, MemoryPage } from "@cadence/contracts/memory";
import * as ScrollArea from "../primitives/ScrollArea";
import * as AlertDialog from "../primitives/AlertDialog";
import { Button, Tip } from "../primitives";
import {
    useClearMemory,
    useForgetMemory,
    useMemoryPage,
    useOlderMemory,
    useRestoreMemory,
    useSetMemoryMode,
} from "../../hooks/ai/use-memory";
import { ShowOlder } from "../shared/ShowOlder";
import { toastName, toastUndo } from "../../lib/utils/undo-toast";
import { cn } from "../../lib/utils";

const SEARCH_AFTER = 30;

const GROUPS: ReadonlyArray<{ title: string; kinds: readonly MemoryKind[] }> = [
    { title: "About you", kinds: ["life", "quirk"] },
    { title: "How you like to work", kinds: ["preference", "constraint", "assist"] },
    { title: "What I’ve noticed", kinds: ["pattern", "duration"] },
];

const MODES: ReadonlyArray<{ mode: MemoryMode; label: string }> = [
    { mode: "off", label: "Off" },
    { mode: "basic", label: "Basic" },
    { mode: "full", label: "Full" },
];

const SOURCE_LINE: Record<MemoryFact["source"], string> = {
    explicit: "you asked me to remember it",
    chat: "from our chat",
    note: "from a task note",
    activity: "from how you work",
    backfill: "from earlier chats",
};

const since = (fact: MemoryFact) =>
    `since ${formatInZone(fact.saidOn, "UTC", { month: "short", year: "numeric" })} · ${SOURCE_LINE[fact.source]}`;

const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;

function CatchUp({ progress, learned, doneAt }: NonNullable<MemoryPage["catchUp"]>) {
    if (doneAt) {
        return (
            <p
                role="status"
                className="rounded-2xl border border-accent-primary/20 bg-accent-primary/8 p-3 text-[13px] leading-relaxed text-twilight-text-soft"
            >
                {learned > 0
                    ? `Done: I read your last 3 months and learned ${things(learned)}.`
                    : "Done: I read your last 3 months. Nothing new to add yet."}
            </p>
        );
    }
    return (
        <div
            role="status"
            className="flex flex-col gap-2 rounded-2xl border border-accent-primary/20 bg-accent-primary/8 p-3 text-[13px] leading-relaxed text-twilight-text-soft"
        >
            <p>
                Getting to know you: reading your last 3 months, a little each night.
                {learned > 0 ? ` ${things(learned)} so far.` : ""}
            </p>
            <div
                role="progressbar"
                aria-label="Reading your last 3 months"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
                className="h-1.5 overflow-hidden rounded-full bg-twilight-surface"
            >
                <div
                    className="h-full rounded-full bg-accent-primary transition-[width] duration-700"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                />
            </div>
        </div>
    );
}

function FactList({
    loading,
    total,
    shown,
    off,
    openId,
    onToggle,
    onForget,
}: {
    loading: boolean;
    total: number;
    shown: MemoryFact[];
    off: boolean;
    openId: string | null;
    onToggle: (id: string | null) => void;
    onForget: (fact: MemoryFact) => void;
}) {
    if (loading) return null;
    if (total === 0) {
        return (
            <p className="py-8 text-center text-sm text-twilight-text-soft">
                {off
                    ? "Memory is off. Nothing is being learned."
                    : "Nothing yet. Just talk to me and I’ll pick things up."}
            </p>
        );
    }
    return GROUPS.map((group) => {
        const items = shown.filter((f) => group.kinds.includes(f.kind));
        if (items.length === 0) return null;
        return (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-1.5">
                <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-twilight-text-muted">
                    {group.title}
                </h3>
                <ul className="flex flex-col gap-1.5">
                    {items.map((fact) => {
                        const open = openId === fact.id;
                        return (
                            <li key={fact.id} className="surface-item rounded-2xl">
                                <button
                                    type="button"
                                    aria-expanded={open}
                                    onClick={() => onToggle(open ? null : fact.id)}
                                    className="flex min-h-11 w-full cursor-pointer items-start gap-2 rounded-2xl px-3 py-2.5 text-left"
                                >
                                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                        <span className="text-sm leading-snug text-twilight-text">{fact.content}</span>
                                        <span className="text-[11px] text-twilight-text-muted">{since(fact)}</span>
                                    </span>
                                    <ChevronRight
                                        size={15}
                                        aria-hidden
                                        className={cn(
                                            "mt-1 shrink-0 text-twilight-text-muted transition-transform",
                                            open && "rotate-90",
                                        )}
                                    />
                                </button>
                                {open ? (
                                    <div className="flex items-center justify-end gap-2 px-3 pb-2.5">
                                        <Button variant="ghost" size="sm" onClick={() => onForget(fact)}>
                                            Forget
                                        </Button>
                                    </div>
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
            </section>
        );
    });
}

function ForgottenList({ items }: { items: MemoryPage["forgotten"] }) {
    if (items.length === 0) return null;
    return (
        <section aria-label="Things you asked me to forget" className="flex flex-col gap-1.5">
            <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-twilight-text-muted">
                Things you asked me to forget
            </h3>
            <ul className="flex flex-wrap gap-1.5">
                {items.map((item) => (
                    <li
                        key={item.id}
                        className="rounded-full border border-twilight-border px-2.5 py-1 text-xs text-twilight-text-soft"
                    >
                        {item.label}
                    </li>
                ))}
            </ul>
        </section>
    );
}

function ClearEverything({ total, onClear }: { total: number; onClear: (turnOff: boolean) => void }) {
    if (total === 0) return null;
    return (
        <AlertDialog.Root>
            <AlertDialog.Trigger asChild>
                <button
                    type="button"
                    className="mx-auto min-h-11 cursor-pointer px-3 text-[13px] text-twilight-text-muted underline-offset-4 hover:text-twilight-text hover:underline"
                >
                    Clear everything
                </button>
            </AlertDialog.Trigger>
            <AlertDialog.Content>
                <AlertDialog.Header>
                    <AlertDialog.Title>Clear everything I know?</AlertDialog.Title>
                    <AlertDialog.Description>
                        Every remembered item is deleted for good, along with what you asked me to forget. Your chats
                        stay.
                    </AlertDialog.Description>
                </AlertDialog.Header>
                <AlertDialog.Footer>
                    <AlertDialog.Cancel asChild>
                        <Button variant="ghost" size="md">
                            Cancel
                        </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                        <Button variant="ghost" size="md" onClick={() => onClear(false)}>
                            Clear
                        </Button>
                    </AlertDialog.Action>
                    <AlertDialog.Action asChild>
                        <Button variant="danger" size="md" onClick={() => onClear(true)}>
                            Clear and turn off
                        </Button>
                    </AlertDialog.Action>
                </AlertDialog.Footer>
            </AlertDialog.Content>
        </AlertDialog.Root>
    );
}

function useFactPages(data: MemoryPage | undefined, older: ReturnType<typeof useOlderMemory>) {
    const [more, setMore] = useState<{ facts: MemoryFact[]; nextCursor: string | null } | null>(null);
    const [forgottenHere, setForgottenHere] = useState<ReadonlySet<string>>(new Set());
    const facts = useMemo(() => {
        const first = data?.facts ?? [];
        const onFirst = new Set(first.map((f) => f.id));
        return [...first, ...(more?.facts ?? []).filter((f) => !onFirst.has(f.id) && !forgottenHere.has(f.id))];
    }, [data?.facts, more?.facts, forgottenHere]);
    const nextCursor = more ? more.nextCursor : (data?.nextCursor ?? null);
    const showOlder = nextCursor
        ? () =>
              older.mutate(nextCursor, {
                  onSuccess: (page) =>
                      setMore({ facts: [...(more?.facts ?? []), ...page.facts], nextCursor: page.nextCursor }),
              })
        : undefined;
    const markForgotten = (id: string, forgotten: boolean) =>
        setForgottenHere((current) => {
            const next = new Set(current);
            if (forgotten) next.add(id);
            else next.delete(id);
            return next;
        });
    return { facts, markForgotten, showOlder };
}

function InactiveNote({ show, onTurnOn }: { show: unknown; onTurnOn: () => void }) {
    if (!show) return null;
    return (
        <p className="rounded-2xl border border-twilight-border bg-twilight-surface/40 p-3 text-[13px] leading-relaxed text-twilight-text-soft">
            Memory is off, so none of this is used. It’s kept until you clear it.{" "}
            <button
                type="button"
                onClick={onTurnOn}
                className="cursor-pointer font-medium text-accent-primary hover:underline"
            >
                Turn on
            </button>
        </p>
    );
}

function FactSearch({ total, query, onQuery }: { total: number; query: string; onQuery: (query: string) => void }) {
    if (total <= SEARCH_AFTER) return null;
    return (
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-twilight-border bg-twilight-surface/40 px-3 text-sm text-twilight-text">
            <Search size={15} aria-hidden className="shrink-0 text-twilight-text-muted" />
            <input
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                placeholder="Search what I know"
                aria-label="Search what I know"
                className="min-w-0 flex-1 bg-transparent placeholder:text-twilight-text-muted"
            />
        </label>
    );
}

export function MemoryOverlay({ onClose, onAsk }: { onClose: () => void; onAsk: (text: string) => void }) {
    const { data, isLoading } = useMemoryPage();
    const setMode = useSetMemoryMode();
    const forget = useForgetMemory();
    const restore = useRestoreMemory();
    const clear = useClearMemory();
    const older = useOlderMemory();
    const [openId, setOpenId] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [draft, setDraft] = useState("");
    const backRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (!document.activeElement || document.activeElement === document.body) backRef.current?.focus();
        }, 350);
        return () => window.clearTimeout(timer);
    }, []);

    const { facts, markForgotten, showOlder } = useFactPages(data, older);
    const chosen = data?.mode ?? "basic";
    const saveMode = (mode: (typeof MODES)[number]["mode"]) => {
        if (!setMode.isPending) setMode.mutate(mode);
    };
    const forgotten = data?.forgotten ?? [];
    const shown = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return needle ? facts.filter((f) => f.content.toLowerCase().includes(needle)) : facts;
    }, [facts, query]);

    const onForget = (fact: MemoryFact) => {
        const forgotten = forget.mutateAsync({ id: fact.id }).then(
            () => true,
            () => false,
        );
        markForgotten(fact.id, true);
        setOpenId(null);
        toastUndo(
            `Forgot “${toastName(fact.content)}”`,
            () =>
                void forgotten.then((ok) => {
                    if (ok) {
                        markForgotten(fact.id, false);
                        restore.mutate(fact.id);
                    }
                }),
            {
                description: "Gone from what I use. Undo brings it back.",
            },
        );
    };

    const ask = () => {
        const text = draft.trim();
        if (!text) return;
        setDraft("");
        onAsk(text);
    };

    return (
        <OverlayPanel label="What Cadence knows" title="What Cadence knows" onClose={onClose} backRef={backRef}>
            <ScrollArea.Pane className="min-h-0 flex-1" viewportClassName="px-3 py-4">
                <div className="flex flex-col gap-5">
                    <div
                        role="radiogroup"
                        aria-label="How much to remember"
                        className="flex gap-1 rounded-full border border-twilight-border bg-twilight-surface/40 p-1"
                    >
                        {MODES.map(({ mode: value, label }, index) => (
                            <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={chosen === value}
                                aria-disabled={setMode.isPending}
                                onClick={() => chosen !== value && saveMode(value)}
                                {...radioProps({
                                    values: MODES.map((option) => option.mode),
                                    value: chosen,
                                    index,
                                    onChange: saveMode,
                                })}
                                className={cn(
                                    "min-h-9 flex-1 cursor-pointer rounded-full text-[13px] font-medium transition-colors",
                                    chosen === value
                                        ? "bg-accent-primary/15 text-twilight-text"
                                        : "text-twilight-text-soft hover:text-twilight-text",
                                )}
                            >
                                {value === "basic" && data?.mode === null ? "Basic (default)" : label}
                            </button>
                        ))}
                    </div>

                    {data?.catchUp ? <CatchUp {...data.catchUp} /> : null}

                    <InactiveNote show={data?.inactive && facts.length > 0} onTurnOn={() => setMode.mutate("basic")} />

                    <FactSearch total={facts.length} query={query} onQuery={setQuery} />

                    <FactList
                        loading={isLoading}
                        total={facts.length}
                        shown={shown}
                        off={chosen === "off"}
                        openId={openId}
                        onToggle={setOpenId}
                        onForget={onForget}
                    />

                    <ShowOlder loadMore={showOlder} isFetching={older.isPending} />

                    <ForgottenList items={forgotten} />

                    <ClearEverything
                        total={facts.length + forgotten.length}
                        onClear={(turnOff) => clear.mutate(turnOff)}
                    />
                </div>
            </ScrollArea.Pane>

            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    ask();
                }}
                className="flex shrink-0 items-center gap-2 border-t border-twilight-border px-3 py-3"
            >
                <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Tell me what to change"
                    aria-label="Tell me what to change"
                    maxLength={500}
                    className="min-h-11 min-w-0 flex-1 rounded-full border border-wash/[0.08] bg-panel-raised/85 px-4 text-sm text-twilight-text outline-none placeholder:text-twilight-text-muted focus-visible:border-accent-primary/35"
                />
                <Tip label="Send" side="top">
                    <button
                        type="submit"
                        disabled={!draft.trim()}
                        aria-label="Send"
                        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full accent-fill press disabled:cursor-default disabled:opacity-40"
                    >
                        <SendHorizontal size={17} aria-hidden />
                    </button>
                </Tip>
            </form>
        </OverlayPanel>
    );
}
