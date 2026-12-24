import { ApiErrorResponse, type ApiError } from "../../types/api";

export interface UnwrappableResponse {
    ok: boolean;
    status: number;
    headers?: Headers;
    json(): Promise<unknown>;
}

const isRetryableStatus = (status: number) => status >= 500 || status === 429;

export async function parseApiError(response: UnwrappableResponse): Promise<ApiErrorResponse> {
    const retryAfter = Number(response.headers?.get("retry-after"));
    const retryAfterSeconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
    try {
        const body = (await response.json()) as ApiError;
        const error: Partial<ApiError["error"]> = body.error ?? {};
        return new ApiErrorResponse({
            status: response.status,
            code: error.code ?? "UNKNOWN_ERROR",
            message: error.message ?? "An unexpected error occurred",
            isRetryable: error.isRetryable ?? isRetryableStatus(response.status),
            requestId: error.requestId,
            retryAfterSeconds,
            issues: error.issues,
        });
    } catch {
        return new ApiErrorResponse({
            status: response.status,
            code: "UNPARSEABLE_ERROR",
            message: `Request failed with status ${response.status}`,
            isRetryable: isRetryableStatus(response.status),
            retryAfterSeconds,
        });
    }
}

export type ResponseData<R> = R extends { json(): Promise<infer B> }
    ? B extends { data: infer D }
        ? D
        : never
    : never;

export async function unwrapResponse<R extends UnwrappableResponse>(response: R): Promise<ResponseData<R>> {
    if (!response.ok) {
        throw await parseApiError(response);
    }
    const json = await response.json();
    return (json as { data: ResponseData<R> }).data;
}
