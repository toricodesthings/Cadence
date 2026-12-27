import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Zap } from "lucide-react";
import { useFocusViews } from "../../hooks/core/use-focus-views";
import { useSettings } from "../../hooks/core/use-settings";
import { useFocusViewUrl } from "../../hooks/ui/use-focus-view-url";
import { useDeviceFlag } from "../../hooks/ui/use-device-flag";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { useFocusViewStore, type CaptureOrder } from "../../stores/focus-view-store";
import { HEADER_LABEL_BUTTON } from "../layout/PageHeader";
import { Tip } from "../primitives";
import { Button } from "../primitives/Button";
import * as Dialog from "../primitives/Dialog";
import { Skeleton, SkeletonLines } from "../primitives/Skeleton";
import { TILE } from "../shared/Composer";
import { lazyWarm } from "../shared/lazy-named";
import { UtilitySheet } from "../shared/UtilitySheet";
import { activeLabelFor, ORDER_LABELS } from "./focus-labels";

const PRESET_WIDTHS = [
    ["28%", "62%"],
    ["24%", "48%"],
    ["32%", "44%"],
];

function FoldSkeleton({ width, children }: { width: string; children?: React.ReactNode }) {
    const { isPhone, isTouch } = useShellMode();
    const tile = isPhone && isTouch;
    return (
        <div className={tile ? TILE : ""}>
            <div className={`flex items-center ${tile ? "min-h-12 gap-2.5 px-4" : "min-h-11 gap-2 px-2"}`}>
                <Skeleton className="size-4 rounded" />
                <Skeleton className={`h-4 rounded-lg ${width}`} />
            </div>
            {children ? (
                <div
                    className={`flex flex-col gap-2 ${tile ? "border-t border-twilight-border/40 p-2" : "px-0.5 pb-1 pt-2"}`}
                >
                    {children}
                </div>
            ) : null}
        </div>
    );
}

function FocusMenuSkeleton({ capture }: { capture: boolean }) {
    const views = useFocusViewStore((state) => state.savedViews);
    const [folded] = useDeviceFlag("focus-presets-folded");
    return (
        <div role="status" aria-label="Loading focus views" className="flex flex-col gap-3">
            <FoldSkeleton width="w-16">
                {folded ? null : (
                    <>
                        <Skeleton className="h-11 rounded-full" />
                        {views.length > 0 ? (
                            <div className="flex flex-col gap-0.5 rounded-[22px] surface-item p-1.5">
                                {views.map((view, i) => (
                                    <div key={view.id} className="flex min-h-[58px] items-center gap-3 px-3 py-2.5">
                                        <Skeleton className="size-8 shrink-0 rounded-full" />
                                        <SkeletonLines
                                            primary={PRESET_WIDTHS[i % 3][0]}
                                            secondary={PRESET_WIDTHS[i % 3][1]}
                                        />
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <Skeleton className="mx-auto my-4 h-5 w-64 rounded-lg" />
                        )}
                    </>
                )}
            </FoldSkeleton>
            <FoldSkeleton width="w-36" />
            {capture ? <FoldSkeleton width="w-12" /> : null}
        </div>
    );
}

const FocusMenu = lazyWarm(() => import("./FocusMenu"), "FocusMenu", FocusMenuSkeleton);

function triggerLabels(capture: boolean, captureOrder: CaptureOrder, activeLabel: string | null) {
    const orderLabel = capture && captureOrder !== "newest" ? ORDER_LABELS[captureOrder] : null;
    return { orderLabel, triggerLabel: [orderLabel, activeLabel].filter(Boolean).join(" · ") || "Focus" };
}

type FocusTriggerProps = {
    compact: boolean;
    label: string;
    orderLabel: string | null;
    active: boolean;
    open: boolean;
    setOpen: (open: boolean) => void;
};

function triggerClass(compact: boolean, orderLabel: string | null, active: boolean): string {
    return compact
        ? `mobile-icon-button relative ${orderLabel ? "!w-auto gap-1 px-2" : ""} ${active || orderLabel ? "bg-accent-primary/15 text-accent-primary" : ""}`
        : `${HEADER_LABEL_BUTTON} ${active ? "surface-control-accent border-accent-primary/25 text-accent-primary" : ""}`;
}

function FocusTrigger({ compact, label, orderLabel, active, open, setOpen }: FocusTriggerProps) {
    const name = label === "Focus" ? "Focus" : `Focus: ${label}`;
    return (
        <Tip label={compact ? name : "Show only what matters now"} side={compact ? undefined : "bottom"}>
            <button
                type="button"
                aria-label={compact ? name : undefined}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
                className={triggerClass(compact, orderLabel, active)}
            >
                <Zap size={compact ? 20 : 16} aria-hidden="true" />
                {compact ? orderLabel && <span className="text-xs">{orderLabel}</span> : label}
                {compact && active && (
                    <span className="absolute right-2 top-2 size-1.5 rounded-full bg-accent-primary" />
                )}
            </button>
        </Tip>
    );
}

type FocusSurfaceProps = { open: boolean; setOpen: (open: boolean) => void; children: React.ReactNode };

function FocusSurface({ open, setOpen, children }: FocusSurfaceProps) {
    const { isPhone, isTouch } = useShellMode();
    if (isPhone && isTouch)
        return (
            <UtilitySheet title="Focus" open={open} onClose={() => setOpen(false)}>
                {children}
            </UtilitySheet>
        );
    return (
        <Dialog.Dialog open={open} onOpenChange={setOpen}>
            <Dialog.DialogContent size="xl" className="flex flex-col gap-4 overflow-hidden">
                <Dialog.DialogHeader className="shrink-0">
                    <Dialog.DialogTitle className="flex items-center gap-2">
                        <Zap size={18} aria-hidden="true" className="shrink-0" />
                        Focus
                    </Dialog.DialogTitle>
                    <Dialog.DialogDescription className="sr-only">
                        Choose what this page shows right now.
                    </Dialog.DialogDescription>
                </Dialog.DialogHeader>
                <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">{children}</div>
                <div className="flex shrink-0 border-t border-twilight-border/60 pt-3">
                    <Button variant="primary" size="md" className="ml-auto min-w-24" onClick={() => setOpen(false)}>
                        Done
                    </Button>
                </div>
            </Dialog.DialogContent>
        </Dialog.Dialog>
    );
}

function focusViewsOn(settings: ReturnType<typeof useSettings>["data"]): boolean {
    const intelligence = settings?.tasks?.intelligence;
    return intelligence?.nlpEnabled !== false && intelligence?.focusViewsEnabled !== false;
}

export function FocusViewBar({ capture = false }: { capture?: boolean }) {
    const shell = useShellMode();
    const { data: userSettings } = useSettings();
    useFocusViews();
    const enabled = focusViewsOn(userSettings);
    const { captureOrder, activePresetId, activeSavedViewId, activeDefinition, savedViews, clearActiveDefinition } =
        useFocusViewStore(
            useShallow((state) => ({
                captureOrder: state.captureOrder,
                activePresetId: state.activePresetId,
                activeSavedViewId: state.activeSavedViewId,
                activeDefinition: state.activeDefinition,
                savedViews: state.savedViews,
                clearActiveDefinition: state.clearActiveDefinition,
            })),
        );

    const [open, setOpen] = useState(false);
    useFocusViewUrl(capture);

    useEffect(() => {
        if (!enabled && activeDefinition) {
            clearActiveDefinition();
        }
    }, [activeDefinition, clearActiveDefinition, enabled]);

    const activeLabel = useMemo(
        () => activeLabelFor(activePresetId, activeSavedViewId, activeDefinition, savedViews),
        [activePresetId, activeSavedViewId, activeDefinition, savedViews],
    );

    if (!enabled && !capture) return null;

    const { orderLabel, triggerLabel } = triggerLabels(capture, captureOrder, activeLabel);

    return (
        <>
            <FocusTrigger
                compact={shell.isCompact}
                label={triggerLabel}
                orderLabel={orderLabel}
                active={Boolean(activeDefinition)}
                open={open}
                setOpen={setOpen}
            />
            <FocusSurface open={open} setOpen={setOpen}>
                <FocusMenu capture={capture} activeLabel={activeLabel} onClose={() => setOpen(false)} />
            </FocusSurface>
        </>
    );
}
