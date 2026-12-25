export const DIALOG_OVERLAY =
    "layer-system-dialog fixed inset-0 bg-scrim/55 duration-200 data-[state=closed]:duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0";

export const DIALOG_SIZES = {
    sm: "w-[min(calc(100vw-2rem),24rem)] max-h-[min(calc(100svh-3rem),48rem)]",
    md: "w-[min(calc(100vw-2rem),28rem)] max-h-[min(calc(100svh-3rem),52rem)]",
    lg: "w-[min(calc(100vw-2rem),32rem)] max-h-[min(calc(100svh-3rem),56rem)]",
    xl: "w-[min(calc(100vw-2rem),38rem)] max-h-[min(calc(100svh-3rem),60rem)]",
    wide: "w-[min(calc(100vw-2rem),44rem)] max-h-[min(calc(100svh-3rem),62rem)]",
    workspace: "w-[min(90vw,68rem)] h-[min(calc(100svh-3rem),64rem)] max-h-[min(calc(100svh-3rem),64rem)]",
    fullscreen: "inset-0 left-0 top-0 h-svh max-h-none w-full translate-x-0 translate-y-0 rounded-none",
} as const;

export type DialogSize = keyof typeof DIALOG_SIZES;

export const DIALOG_CONTENT =
    "cadence-dialog surface-dialog layer-system-dialog fixed left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-[var(--radius-dialog)] p-6 duration-200 data-[state=closed]:duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-[0.96] data-[state=open]:zoom-in-[0.96]";

export const DIALOG_SHEET =
    "inset-x-0 left-0 top-auto bottom-0 max-h-[calc(100dvh-max(1rem,env(safe-area-inset-top)))] w-full max-w-none translate-x-0 translate-y-0 rounded-b-none rounded-t-[var(--radius-dialog)] pt-9 pb-[max(1.5rem,env(safe-area-inset-bottom))] data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom duration-[280ms] data-[state=closed]:duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]";

export const DIALOG_HEADER = "flex flex-col gap-1.5 text-center sm:text-left";
export const DIALOG_FOOTER = "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end";
export const DIALOG_TITLE = "text-lg font-semibold leading-tight tracking-tight text-twilight-text";
export const DIALOG_DESCRIPTION = "text-sm leading-relaxed text-twilight-text-muted";
