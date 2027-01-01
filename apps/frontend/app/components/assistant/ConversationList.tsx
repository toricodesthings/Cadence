import { useState, type ReactNode } from "react";
import type { ConversationListItem as Conversation } from "@cadence/contracts/ai";
import { Drawer, DrawerTitle } from "../primitives/Drawer";
import { useAssistantDrawerStore } from "../../stores/assistant-store";
import {
    Plus,
    CircleAlert,
    ChevronRight,
    ChevronDown,
    SquarePen,
    ArrowUpDown,
    ArrowDownWideNarrow,
    ArrowUpNarrowWide,
    ArrowDownAZ,
} from "lucide-react";
import { AssistantSigil } from "./AssistantSigil";
import { Reveal } from "../shared/Reveal";
import * as ScrollArea from "../primitives/ScrollArea";
import { Button } from "../primitives/Button";
import { OverlayPanel } from "./OverlayPanel";
import { Skeleton } from "../primitives/Skeleton";
import { useConversations } from "../../hooks/ai/use-conversations";
import {
    useRenameConversation,
    useArchiveConversation,
    useDeleteConversation,
    useSetConversationLearn,
} from "../../hooks/ai/use-conversation-mutations";
import { ConversationListItem } from "./ConversationListItem";
import { useMemoryPage } from "../../hooks/ai/use-memory";
import { ClearArchiveButton } from "./ClearArchiveButton";
import * as DropdownMenu from "../primitives/DropdownMenu";
import { Tip } from "../primitives";
import { HEADER_ICON_BUTTON } from "../layout/PageHeader";
import { NAV_GROUP_LABEL } from "../layout/NavigationRow";
import { useDeviceValue } from "../../hooks/ui/use-device-flag";
import { getUserZone } from "../../lib/utils/user-zone";
import {
    groupByMonth,
    sortConversations,
    toConversationSort,
    type ConversationSort,
} from "../../lib/ai/conversation-groups";

const SORT_OPTIONS = [
    { value: "newest", label: "Newest first", icon: ArrowDownWideNarrow },
    { value: "oldest", label: "Oldest first", icon: ArrowUpNarrowWide },
    { value: "title", label: "Title", icon: ArrowDownAZ },
] as const;

type ListProps = {
    activeConversationId: string | null;
    onNewChat: () => void;
    onSelect: (id: string) => void;
};

function activeRows(list: Conversation[], sort: ConversationSort, item: (conversation: Conversation) => ReactNode) {
    if (sort === "title") return list.map(item);
    return groupByMonth(list, getUserZone()).map((group) => (
        <section key={group.label} aria-label={group.label} className="space-y-0.5">
            <h3 className={`${NAV_GROUP_LABEL} pt-3 pb-1`}>{group.label}</h3>
            {group.items.map(item)}
        </section>
    ));
}

function ConversationListBody({
    activeConversationId,
    onNewChat,
    onSelect,
    className,
    sort = "newest",
}: ListProps & { className: string; sort?: ConversationSort }) {
    const { data: conversations, isLoading, isError, refetch } = useConversations();
    const rename = useRenameConversation();
    const archive = useArchiveConversation();
    const del = useDeleteConversation();
    const setLearn = useSetConversationLearn();
    const { data: memoryPage } = useMemoryPage();
    const learnSwitch = memoryPage && !memoryPage.inactive;
    const [showArchived, setShowArchived] = useState(false);

    const sorted = sortConversations(conversations ?? [], sort);
    const active = sorted.filter((c) => !c.archived);
    const archived = sorted.filter((c) => c.archived);
    const conversationItem = (c: (typeof active)[number]) => (
        <ConversationListItem
            key={c.id}
            conversation={c}
            active={c.id === activeConversationId}
            onSelect={() => onSelect(c.id)}
            onRename={(title) => rename.mutate({ id: c.id, title })}
            onArchive={(archived) => archive.mutate({ id: c.id, archived })}
            onDelete={() => del.mutate({ id: c.id, title: c.title?.trim() || "conversation" })}
            onToggleLearn={learnSwitch ? (learn) => setLearn.mutate({ id: c.id, learn }) : undefined}
        />
    );

    return (
        <ScrollArea.Pane className="min-h-0 flex-1" viewportClassName={className}>
            {isLoading ? (
                <div className="space-y-1.5 p-1" aria-busy="true" aria-label="Loading conversations">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="flex items-center justify-between rounded-xl px-3 py-2.5">
                            <Skeleton className="h-4 w-40" />
                            <Skeleton className="h-3 w-10" />
                        </div>
                    ))}
                </div>
            ) : isError ? (
                <button
                    type="button"
                    onClick={() => void refetch()}
                    className="flex w-full items-start gap-2 rounded-xl border border-twilight-border bg-twilight-surface px-3 py-3 text-left text-twilight-text-soft transition-colors hover:bg-twilight-surface-hover cursor-pointer"
                >
                    <CircleAlert size={14} className="mt-0.5 shrink-0 text-feedback-error" />
                    <span className="text-sm">Couldn’t load your conversations. Tap to try again.</span>
                </button>
            ) : active.length === 0 && archived.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-center">
                    <div className="mb-4 flex h-12 w-12 min-w-12 items-center justify-center rounded-full bg-accent-primary/15 text-accent-primary glow-accent">
                        <AssistantSigil size={28} />
                    </div>
                    <p className="text-sm font-medium text-twilight-text">No conversations yet</p>
                    <p className="mt-2 max-w-[240px] text-[13px] leading-relaxed text-twilight-text-muted">
                        Every chat is saved here, so you can pick any thread back up right where you left it.
                    </p>
                    <Button
                        variant="cardPrimary"
                        size="none"
                        onClick={onNewChat}
                        className="mt-5 h-9 min-h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold"
                    >
                        <Plus size={14} />
                        Start a chat
                    </Button>
                </div>
            ) : (
                <div className="space-y-0.5 p-1">
                    {activeRows(active, sort, conversationItem)}

                    {archived.length > 0 ? (
                        <div className="pt-1">
                            <button
                                type="button"
                                onClick={() => setShowArchived((v) => !v)}
                                className="flex w-full items-center gap-1 rounded-lg px-3 py-2 text-[12px] text-twilight-text-muted transition-colors hover:text-twilight-text-soft cursor-pointer pointer-coarse:min-h-11 pointer-coarse:text-[13px]"
                            >
                                {showArchived ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                Show archived ({archived.length})
                            </button>
                            <Reveal open={showArchived} className="space-y-0.5">
                                {archived.map(conversationItem)}
                                <div className="flex justify-center px-2 pb-1 pt-3">
                                    <ClearArchiveButton />
                                </div>
                            </Reveal>
                        </div>
                    ) : null}
                </div>
            )}
        </ScrollArea.Pane>
    );
}

export function ConversationList({ onClose, ...props }: ListProps & { onClose: () => void }) {
    return (
        <OverlayPanel
            label="Saved conversations"
            title="Conversations"
            onClose={onClose}
            autoFocusBack={false}
            prominent
            action={
                <Button
                    variant="cardPrimary"
                    size="none"
                    onClick={props.onNewChat}
                    className="h-11 min-h-11 gap-1.5 rounded-full px-4 text-sm font-semibold"
                >
                    <Plus size={16} aria-hidden />
                    New chat
                </Button>
            }
        >
            <ConversationListBody {...props} className="px-2 py-2" />
        </OverlayPanel>
    );
}

export function ConversationDrawer(props: ListProps) {
    const open = useAssistantDrawerStore((state) => state.open);
    const setOpen = useAssistantDrawerStore((state) => state.setOpen);
    const close = () => setOpen(false);
    const [savedSort, setSavedSort] = useDeviceValue("cadence:conversations:sort");
    const sort = toConversationSort(savedSort);
    return (
        <Drawer open={open} onClose={close} store={useAssistantDrawerStore}>
            <header className="flex min-h-16 shrink-0 items-center px-5">
                <DrawerTitle
                    data-sheet-heading
                    tabIndex={-1}
                    className="min-w-0 flex-1 truncate font-display text-2xl font-semibold text-twilight-text"
                >
                    Conversations
                </DrawerTitle>
                <DropdownMenu.Root>
                    <Tip label="Sort conversations" side="bottom">
                        <DropdownMenu.Trigger asChild>
                            <button
                                type="button"
                                aria-label="Sort conversations"
                                className={`glass-button ${HEADER_ICON_BUTTON}`}
                            >
                                <ArrowUpDown size={18} aria-hidden="true" />
                            </button>
                        </DropdownMenu.Trigger>
                    </Tip>
                    <DropdownMenu.Content align="end">
                        <DropdownMenu.Label>Sort by</DropdownMenu.Label>
                        <DropdownMenu.RadioGroup
                            value={sort}
                            onValueChange={(next) => setSavedSort(toConversationSort(next))}
                        >
                            {SORT_OPTIONS.map(({ value, label, icon: Icon }) => (
                                <DropdownMenu.RadioItem key={value} value={value}>
                                    <Icon size={14} aria-hidden="true" />
                                    {label}
                                </DropdownMenu.RadioItem>
                            ))}
                        </DropdownMenu.RadioGroup>
                    </DropdownMenu.Content>
                </DropdownMenu.Root>
            </header>
            <ConversationListBody
                {...props}
                sort={sort}
                onSelect={(id) => {
                    close();
                    props.onSelect(id);
                }}
                onNewChat={() => {
                    close();
                    props.onNewChat();
                }}
                className="px-2 pt-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))]"
            />
            <div className="absolute inset-x-0 bottom-0 flex justify-end px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                <button
                    type="button"
                    onClick={() => {
                        close();
                        props.onNewChat();
                    }}
                    className="flex h-12 cursor-pointer items-center gap-2 rounded-full px-5 font-display text-[15px] font-medium accent-fill press"
                >
                    <SquarePen size={18} aria-hidden="true" />
                    New chat
                </button>
            </div>
        </Drawer>
    );
}
