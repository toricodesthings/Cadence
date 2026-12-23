import type { AppContext } from "./types";
import { tracing } from "cloudflare:workers";
import { routePath } from "hono/route";
import { logger, hashIdentifier, shorten, issuesFromError, type IssueSummary, type LogLevel } from "./log";

const REQUEST_ID_HEADER = "x-request-id";

const QUERY_SUMMARY_KEYS = new Set([
    "state",
    "projectId",
    "priority",
    "isPinned",
    "effort",
    "archived",
    "limit",
    "offset",
]);

const JSON_SUMMARY_KEYS = new Set([
    "state",
    "projectId",
    "priority",
    "isPinned",
    "archived",
    "status",
    "orderIndex",
    "taskIds",
]);

const PARAM_SUMMARY_KEYS = new Set(["id", "tagId"]);

function summarizeValue(key: string, value: unknown) {
    if (value === undefined) return undefined;

    if (typeof value === "string") {
        if (key === "title") return value.length;
        return shorten(value);
    }

    if (Array.isArray(value)) {
        return value.length;
    }

    return value;
}

function sanitizeRecord(data: Record<string, unknown>, allowedKeys: Set<string>) {
    const summary: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(data)) {
        if (!allowedKeys.has(key)) continue;
        const nextKey = key === "taskIds" ? "taskIdsCount" : key;
        summary[nextKey] = summarizeValue(key, value);
    }

    return summary;
}

function levelForStatus(status: number): LogLevel {
    if (status >= 500) return "error";
    if (status >= 400) return "warn";
    return "info";
}

export function getRequestId(c: AppContext) {
    return c.get("requestId");
}

function getRouteLabel(c: AppContext) {
    return routePath(c) || c.req.path;
}

export function setRequestErrorCode(c: AppContext, errorCode: string) {
    c.set("errorCode", errorCode);
}

function markLogged(c: AppContext) {
    c.set("logged", true);
}

async function baseLogFields(c: AppContext, requestId: string) {
    const userId = c.var.userId;
    return {
        requestId,
        method: c.req.method,
        path: c.req.path,
        route: getRouteLabel(c),
        userHash: userId ? await hashIdentifier(userId) : null,
        timingMs: Date.now() - c.get("requestStartedAt"),
    };
}

const MAX_CLIENT_REQUEST_ID_LENGTH = 128;

const CLIENT_REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeClientRequestId(raw: string | undefined): string | undefined {
    if (!raw) return undefined;
    const trimmed = raw.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_CLIENT_REQUEST_ID_LENGTH) return undefined;
    if (!CLIENT_REQUEST_ID_PATTERN.test(trimmed)) return undefined;
    return trimmed;
}

export function createRequestContext() {
    return async (c: AppContext, next: () => Promise<void>) => {
        const requestId = crypto.randomUUID();

        const clientRequestId = sanitizeClientRequestId(c.req.header(REQUEST_ID_HEADER));

        c.set("requestId", requestId);
        c.set("requestStartedAt", Date.now());

        await tracing.enterSpan("http.response", async (span) => {
            await next();
            const responseMs = Date.now() - c.get("requestStartedAt");
            span.setAttribute("http.response_ms", responseMs);
            c.header("Server-Timing", `app;dur=${responseMs}`);
        });

        c.header(REQUEST_ID_HEADER, requestId);

        const status = c.res.status;

        if (status < 400 || status === 401 || status === 404 || c.get("logged")) {
            return;
        }

        logger[levelForStatus(status)]("http", "request_completed", {
            ...(await baseLogFields(c, requestId)),
            status,
            errorCode: c.var.errorCode,
            ...(clientRequestId ? { clientRequestId } : {}),
        });
    };
}

export async function logValidationFailure(c: AppContext, target: string, issues: IssueSummary[], rawData: unknown) {
    const requestId = getRequestId(c);
    const record = rawData && typeof rawData === "object" ? (rawData as Record<string, unknown>) : {};
    const allowedKeys =
        target === "json" ? JSON_SUMMARY_KEYS : target === "param" ? PARAM_SUMMARY_KEYS : QUERY_SUMMARY_KEYS;

    markLogged(c);
    logger.warn("http", "validation_failed", {
        ...(await baseLogFields(c, requestId)),
        status: 400,
        errorCode: "INVALID_REQUEST",
        issues,
        target,
        input: sanitizeRecord(record, allowedKeys),
    });
}

export async function logErrorResponse(c: AppContext, error: unknown, status: number, errorCode: string) {
    const requestId = getRequestId(c);

    markLogged(c);
    logger[levelForStatus(status)]("http", "request_failed", {
        ...(await baseLogFields(c, requestId)),
        status,
        errorCode,
        issues: issuesFromError(error),
    });
}
