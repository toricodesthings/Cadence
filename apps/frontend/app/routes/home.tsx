import { HEADER_ICON_BUTTON } from "../components/layout/PageHeader";
import { useTaskDetailSelection } from "../hooks/ui/use-task-detail-selection";
import { useState, useMemo, useCallback } from "react";
import { CalendarDays, Inbox, PanelRightClose, PanelRightOpen } from "lucide-react";
export { RouteErrorBoundary as ErrorBoundary } from "../components/shared/RouteErrorBoundary";
import { MainLayout } from "../components/layout/MainLayout";
import { LocationNotice } from "../components/location/LocationNotice";
import { PageContent } from "../components/layout/PageLayout";
import { BoardSkeleton, TaskListSkeleton } from "../components/tasks/TaskListSkeleton";
import { Composer } from "../components/shared/Composer";
import { ContextualAddOrb } from "../components/shared/ContextualAddOrb";
import { CaptureInput, useCaptureComposer } from "../components/holding/CaptureInput";
import { CaptureGreeting, CaptureWindow } from "../components/holding/CaptureGreeting";
import { HoldingFeed } from "../components/holding/HoldingFeed";
import { ScrollAreaWrapper } from "../components/shared/ScrollAreaWrapper";
import { EditSidePanelRail } from "../components/shared/EditSidePanelRail";
import { Button } from "../components/primitives/Button";
import { Tip } from "../components/primitives/Tooltip";
import { ResponsiveOverlayPanel } from "../components/shared/ResponsiveOverlayPanel";
import { HoldingPlannerPanel } from "../components/holding/HoldingPlannerPanel";
import { PlaceDndProvider } from "../components/holding/placing";
import { EditSidePanel } from "../components/shared/EditSidePanel";
import { useRightPanelStore } from "../stores/right-panel-store";
import { useAssistantStore } from "../stores/assistant-store";
import { useCaptureFeed } from "../hooks/inbox/use-capture-feed";
import { FocusViewBar } from "../components/focus-views/FocusViewBar";
import { useShellMode } from "../hooks/ui/use-shell-mode";
import { useRouteFocus } from "../hooks/search/use-route-focus";
import { useRouteViewMode } from "../hooks/ui/use-route-view-mode";
import { SortMenu } from "../components/shared/SortMenu";

type CaptureFeed = ReturnType<typeof useCaptureFeed>;
type CaptureItem = CaptureFeed["inboxItems"][number] | CaptureFeed["notes"][number];
type Selection = ReturnType<typeof useTaskDetailSelection>;
type PlaceSelection = {
    item: CaptureItem | null;
    taskId: string | null;
    setItemId: (id: string | null) => void;
    setTaskId: (id: string | null) => void;
    onSelectTask: (id: string) => void;
};

function placeRail({
    item,
    taskId,
    onCloseCapture,
    setItemId,
    setTaskId,
    onSelectTask,
}: PlaceSelection & { onCloseCapture: () => void }) {
    if (item) {
        return (
            <EditSidePanel
                kind="capture"
                item={item}
                onClose={onCloseCapture}
                onOpenFullEditor={(id) => {
                    setItemId(null);
                    setTaskId(id);
                }}
            />
        );
    }
    if (taskId) return <EditSidePanel kind="task" taskId={taskId} onClose={() => setTaskId(null)} />;
    return <HoldingPlannerPanel onSelectTask={(id) => onSelectTask(id)} />;
}

function railStateOf(assistantOpen: boolean, railView: string, hasPanelContent: unknown) {
    const showsAssistant = assistantOpen && (railView === "assistant" || !hasPanelContent);
    return { showsAssistant, open: Boolean(showsAssistant || hasPanelContent) };
}

function wideRailToggle(showsAssistant: boolean, open: boolean, onToggle: () => void) {
    const label = showsAssistant ? "Hide Cadence" : open ? "Hide Place panel" : "Show Place panel";
    return (
        <Tip label={label} side="bottom">
            <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={onToggle}
                className="btn-icon rounded-2xl"
                aria-label={label}
            >
                {open ? (
                    <PanelRightClose size={18} aria-hidden="true" />
                ) : (
                    <PanelRightOpen size={18} aria-hidden="true" />
                )}
            </Button>
        </Tip>
    );
}

function placeButton(onOpen: () => void) {
    return (
        <Tip label="Place" side="bottom">
            <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={onOpen}
                className={HEADER_ICON_BUTTON}
                aria-label="Place"
            >
                <CalendarDays size={16} aria-hidden="true" />
            </Button>
        </Tip>
    );
}

function captureFeedBody(loading: boolean, board: boolean, feed: React.ComponentProps<typeof HoldingFeed>) {
    if (!loading) return <HoldingFeed {...feed} />;
    return board ? <BoardSkeleton /> : <TaskListSkeleton />;
}

// A phone's band sits right on the board, which brings its own top padding.
const boardLeadPadding = (isTouch: boolean) =>
    isTouch ? ({ verticalPadding: "none", className: "pt-[var(--cadence-page-padding-y)]" } as const) : {};

function captureBody({
    shell,
    board,
    allClear,
    loading,
    onSelectTask,
    onClarify,
}: {
    shell: ReturnType<typeof useShellMode>;
    board: boolean;
    allClear: boolean;
    loading: boolean;
    onSelectTask: React.ComponentProps<typeof HoldingFeed>["onSelectTask"];
    onClarify: React.ComponentProps<typeof HoldingFeed>["onClarifyInboxItem"];
}) {
    const feed = captureFeedBody(loading, board, {
        onSelectTask,
        onClarifyInboxItem: onClarify,
        view: board ? "kanban" : "list",
        greet: shell.isTouch && !board,
    });
    const greetingLine = !allClear && (
        <CaptureGreeting className="mb-2 pl-4 transition-opacity duration-300 motion-reduce:transition-none group-has-data-active/capture:opacity-0" />
    );

    return board ? (
        <>
            <PageContent width="default" {...boardLeadPadding(shell.isTouch)}>
                {!shell.isCompact && <LocationNotice />}
                <div className="group/capture">
                    {shell.isTouch ? (
                        !allClear && <CaptureWindow variant="band" />
                    ) : (
                        <>
                            {greetingLine}
                            <CaptureInput />
                        </>
                    )}
                </div>
            </PageContent>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">{feed}</div>
        </>
    ) : (
        <ScrollAreaWrapper>
            <PageContent width="default">
                {!shell.isCompact && <LocationNotice />}
                {!shell.isTouch && (
                    <div className="group/capture mb-6 pt-1">
                        {greetingLine}
                        <CaptureInput />
                    </div>
                )}
                {feed}
            </PageContent>
        </ScrollAreaWrapper>
    );
}

function placeOverlay({
    item,
    taskId,
    open,
    onClose,
    mode,
    setMode,
    setOpen,
    setItemId,
    setTaskId,
    onSelectTask,
}: PlaceSelection & {
    open: boolean;
    onClose: () => void;
    mode: Selection["mobileDetailMode"];
    setMode: Selection["setMobileDetailMode"];
    setOpen: (open: boolean) => void;
}) {
    return (
        <ResponsiveOverlayPanel
            ariaLabel={item ? "Clarify capture" : taskId ? "Task details" : "Place"}
            open={open}
            onClose={onClose}
            mode={taskId || item ? mode : "peek"}
            fill
        >
            <>
                {item ? (
                    <EditSidePanel
                        kind="capture"
                        key={`clarify-mobile-${item.id}`}
                        item={item}
                        detailMode={mode}
                        onDetailModeChange={setMode}
                        onClose={() => {
                            setItemId(null);
                            setOpen(false);
                        }}
                        onOpenFullEditor={(taskId) => {
                            setItemId(null);
                            setTaskId(taskId);
                            setMode("peek");
                        }}
                    />
                ) : taskId ? (
                    <EditSidePanel
                        kind="task"
                        key={`holding-mobile-edit-${taskId}`}
                        taskId={taskId}
                        detailMode={mode}
                        onDetailModeChange={setMode}
                        onClose={() => {
                            setTaskId(null);
                            setOpen(false);
                        }}
                    />
                ) : (
                    <HoldingPlannerPanel
                        key="holding-mobile-planner"
                        onSelectTask={(id) => onSelectTask(id)}
                        onClose={() => setOpen(false)}
                    />
                )}
            </>
        </ResponsiveOverlayPanel>
    );
}

export default function HomeRoute() {
    const shell = useShellMode();
    const { view, setView } = useRouteViewMode("capture");
    const board = view === "kanban";
    const [captureOpen, setCaptureOpen] = useState(false);
    const { reset: _resetCapture, ...captureComposer } = useCaptureComposer({
        onSaved: () => undefined,
    });
    const [selectedInboxItemId, setSelectedInboxItemId] = useState<string | null>(null);
    const {
        selectedTaskId,
        setSelectedTaskId,
        mobilePanelOpen,
        setMobilePanelOpen,
        mobileDetailMode,
        setMobileDetailMode,
        handleSelectTask,
    } = useTaskDetailSelection(() => setSelectedInboxItemId(null));

    const captureFeed = useCaptureFeed();
    const inboxItems = useMemo(
        () => [...captureFeed.inboxItems, ...captureFeed.notes],
        [captureFeed.inboxItems, captureFeed.notes],
    );
    const tasksLoading = captureFeed.isLoading;
    const allClear = !tasksLoading && captureFeed.isEmpty;
    const { holdingPanelOpen, holdingPanelWidth, setHoldingPanelWidth, toggleHoldingPanel, railView } =
        useRightPanelStore();
    const { assistantPanelOpen, toggleAssistantPanel } = useAssistantStore();

    useRouteFocus({
        onFocusMatch: ({ focusKind, focusId }) => {
            if (focusKind === "inbox" && focusId) {
                setSelectedInboxItemId(focusId);
                setMobilePanelOpen(true);
            }
        },
    });

    const selectedInboxItem = useMemo(
        () => inboxItems.find((i) => i.id === selectedInboxItemId) ?? null,
        [inboxItems, selectedInboxItemId],
    );

    const hasPanelContent = selectedTaskId || selectedInboxItem || holdingPanelOpen;

    const clearSelection = useCallback(() => {
        setSelectedTaskId(null);
        setSelectedInboxItemId(null);
    }, [setSelectedTaskId]);

    const sidePanel = (
        <EditSidePanelRail
            ariaLabel="Resize Place panel"
            width={holdingPanelWidth}
            onWidthChange={setHoldingPanelWidth}
        >
            {hasPanelContent
                ? placeRail({
                      item: selectedInboxItem,
                      taskId: selectedTaskId,
                      onCloseCapture: clearSelection,
                      setItemId: setSelectedInboxItemId,
                      setTaskId: setSelectedTaskId,
                      onSelectTask: handleSelectTask,
                  })
                : null}
        </EditSidePanelRail>
    );

    const handleClarifyInboxItem = (itemId: string) => {
        const next = itemId === selectedInboxItemId ? null : itemId;
        setSelectedTaskId(null);
        setSelectedInboxItemId(next);
        if (!shell.isWide) {
            setMobileDetailMode("peek");
            setMobilePanelOpen(Boolean(next));
        }
    };

    const { showsAssistant: railShowsAssistant, open: railOpen } = railStateOf(
        assistantPanelOpen,
        railView,
        hasPanelContent,
    );
    const toggleRail = () => {
        if (railShowsAssistant) toggleAssistantPanel();
        else if (hasPanelContent) {
            clearSelection();
            if (holdingPanelOpen) toggleHoldingPanel();
        } else toggleHoldingPanel();
    };
    const headerRight = shell.isWide
        ? wideRailToggle(railShowsAssistant, railOpen, toggleRail)
        : placeButton(() => {
              clearSelection();
              setMobilePanelOpen(true);
          });

    return (
        <PlaceDndProvider>
            <MainLayout
                requireAuth
                hideContextualOrb
                sidePanel={sidePanel}
                sidePanelActive={Boolean(hasPanelContent)}
                sidePanelLabel="Place"
                headerRight={
                    <div className="flex items-center gap-2">
                        <FocusViewBar capture />
                        {shell.isWide ? null : headerRight}
                        <SortMenu view={view} onViewChange={setView} />
                        {shell.isWide ? headerRight : null}
                    </div>
                }
                compactHeaderRightInline
                shellHeader={{
                    title: "Capture",
                    icon: <Inbox size={18} aria-hidden="true" />,
                    accentColor: "var(--accent-nav-capture, var(--accent-primary))",
                }}
            >
                {captureBody({
                    shell,
                    board,
                    allClear,
                    loading: tasksLoading,
                    onSelectTask: handleSelectTask,
                    onClarify: handleClarifyInboxItem,
                })}
                {shell.isTouch && (
                    <>
                        <ContextualAddOrb directCapture onOpen={() => setCaptureOpen(true)} />
                        <Composer
                            open={captureOpen}
                            onClose={() => setCaptureOpen(false)}
                            {...captureComposer}
                            isDirty={false}
                            closeLabel="Done"
                        />
                    </>
                )}

                {!shell.isWide &&
                    placeOverlay({
                        item: selectedInboxItem,
                        taskId: selectedTaskId,
                        open: mobilePanelOpen,
                        onClose: () => {
                            setMobilePanelOpen(false);
                            clearSelection();
                        },
                        mode: mobileDetailMode,
                        setMode: setMobileDetailMode,
                        setOpen: setMobilePanelOpen,
                        setItemId: setSelectedInboxItemId,
                        setTaskId: setSelectedTaskId,
                        onSelectTask: handleSelectTask,
                    })}
            </MainLayout>
        </PlaceDndProvider>
    );
}
