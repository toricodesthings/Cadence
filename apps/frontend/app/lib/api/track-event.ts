import {
    CLIENT_ERROR_NAMES,
    TRACK_BATCH_MAX,
    type ClientError,
    type UsageEvent,
    type PerformanceSample,
} from "@cadence/contracts/events";
import { type ErrorCode } from "@cadence/contracts/common";
import { ERROR_CODES } from "@cadence/contracts/constants";
import { CADENCE_VERSION } from "../constants/app-info";
import { startupRoute } from "../startup-timing";
import { IS_DESKTOP_RUNTIME } from "../../platform/runtime";
import { setErrorReporter } from "../log";
import { apiClient } from "./client";

export interface UsageEventMetadata {
    surface?: string;
    route?: string;
    input_method?: "click" | "keyboard" | "context_menu" | "touch" | "dnd" | "command_palette";
    object_type?: "task" | "capture" | "habit" | "project" | "event" | "schedule_cell";
    confidence_tier?: "high" | "medium" | "low";
    outcome?: string;
    latency_ms?: number;
    selection_count?: number;
    [key: string]: unknown;
}

const pendingEvents: Array<{ event: UsageEvent; metadata?: UsageEventMetadata }> = [];
const pendingPerformance: PerformanceSample[] = [];
const pendingErrors: ClientError[] = [];
let seenErrors = new WeakSet<object>();
let errorCount = 0;
let delivery: AbortController | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let diagnosticsEnabled = false;
let crashReportsEnabled = false;

export function setDiagnosticsEnabled(enabled: boolean) {
    diagnosticsEnabled = enabled;
    if (!enabled) {
        pendingEvents.length = pendingPerformance.length = 0;
        if (flushTimer) clearTimeout(flushTimer);
        flushTimer = null;
        delivery?.abort();
        delivery = null;
        if (pendingErrors.length) scheduleFlush();
    }
}

export function setCrashReportsEnabled(enabled: boolean) {
    crashReportsEnabled = enabled;
    if (!enabled) {
        pendingErrors.length = 0;
        seenErrors = new WeakSet();
        errorCount = 0;
        delivery?.abort();
        delivery = null;
    }
}

function errorIdentity(value: { name?: unknown; code?: unknown }): Pick<ClientError, "name" | "code"> {
    return {
        name: (CLIENT_ERROR_NAMES as readonly unknown[]).includes(value.name)
            ? (value.name as ClientError["name"])
            : "Other",
        ...((ERROR_CODES as readonly unknown[]).includes(value.code) ? { code: value.code as ErrorCode } : {}),
    };
}

export function trackClientError(error: unknown, kind: ClientError["kind"]) {
    if (!crashReportsEnabled || errorCount >= TRACK_BATCH_MAX || typeof window === "undefined") return;
    const value = error && typeof error === "object" ? (error as { name?: unknown; code?: unknown }) : {};
    if (value.name === "AbortError" || seenErrors.has(value)) return;
    seenErrors.add(value);
    errorCount++;
    pendingErrors.push({
        kind,
        ...errorIdentity(value),
        route: startupRoute(window.location.pathname),
        platform: IS_DESKTOP_RUNTIME ? "desktop" : "web",
        version: CADENCE_VERSION,
    });
    scheduleFlush();
}

setErrorReporter(trackClientError);

function scheduleFlush() {
    if (!flushTimer)
        flushTimer = setTimeout(() => {
            void flushEvents();
        }, 5_000);
}

export function trackPerformance(samples: PerformanceSample[]) {
    if (!diagnosticsEnabled || !samples.length) return;
    pendingPerformance.push(...samples.slice(0, TRACK_BATCH_MAX));
    pendingPerformance.splice(0, Math.max(0, pendingPerformance.length - TRACK_BATCH_MAX));
    scheduleFlush();
}

export function trackUsageEvent(event: UsageEvent, metadata?: UsageEventMetadata) {
    if (!diagnosticsEnabled) return;
    pendingEvents.push({ event, metadata });
    pendingEvents.splice(0, Math.max(0, pendingEvents.length - TRACK_BATCH_MAX * 2));
    scheduleFlush();
}

const hasPending = () => Boolean(pendingEvents.length || pendingPerformance.length || pendingErrors.length);

const sendAny = (items: unknown[], send: () => Promise<unknown>) => (items.length ? [send()] : []);

async function flushEvents() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    if (delivery) return;
    if (!hasPending()) return;

    const batch = pendingEvents.splice(0, TRACK_BATCH_MAX);
    const samples = pendingPerformance.splice(0, TRACK_BATCH_MAX);
    const errors = pendingErrors.splice(0, TRACK_BATCH_MAX);
    const controller = new AbortController();
    delivery = controller;

    try {
        await Promise.allSettled([
            ...sendAny(batch, () =>
                apiClient.api.events.batch.$post(
                    { json: { events: batch } },
                    { init: { signal: controller.signal, keepalive: true } },
                ),
            ),
            ...sendAny(samples, () =>
                apiClient.api.events.performance.$post(
                    { json: { samples } },
                    { init: { signal: controller.signal, keepalive: true } },
                ),
            ),
            ...sendAny(errors, () =>
                apiClient.api.events.errors.$post(
                    { json: { errors } },
                    { init: { signal: controller.signal, keepalive: true } },
                ),
            ),
        ]);
    } catch {
    } finally {
        if (delivery === controller) delivery = null;
        if (delivery === null && hasPending()) scheduleFlush();
    }
}

if (typeof window !== "undefined") {
    window.addEventListener("error", (event) => trackClientError(event.error, "runtime"));
    window.addEventListener("unhandledrejection", (event) => trackClientError(event.reason, "unhandled_rejection"));
    window.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            void flushEvents();
        }
    });
}
