import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { ZodSchema } from "zod";
import { uuidParamSchema } from "@cadence/contracts/common";
import { createErrorBody } from "./errors";
import { getRequestId, logValidationFailure, setRequestErrorCode } from "./request-log";
import type { AppContext } from "./types";
import type { IssueSummary } from "./log";

function formatIssues(issues: Array<{ code: string; message: string; path?: PropertyKey[] }>): IssueSummary[] {
    return issues.map((issue) => ({
        code: issue.code,
        message: issue.message,
        path: issue.path?.join(".") ?? "",
    }));
}

export function apiValidator<T extends keyof ValidationTargets, S extends ZodSchema>(target: T, schema: S) {
    return zValidator(target, schema, async (result, c) => {
        if (result.success) {
            return;
        }

        const ctx = c as unknown as AppContext;
        const issues = formatIssues(result.error.issues);
        setRequestErrorCode(ctx, "INVALID_REQUEST");
        await logValidationFailure(ctx, target, issues, result.data);

        return c.json(
            createErrorBody({
                code: "INVALID_REQUEST",
                message: "Request validation failed",
                status: 400,
                requestId: getRequestId(ctx),
                issues,
            }),
            400,
        );
    });
}

/** The `:id` path parameter almost every route takes. */
export const idParam = apiValidator("param", uuidParamSchema);
