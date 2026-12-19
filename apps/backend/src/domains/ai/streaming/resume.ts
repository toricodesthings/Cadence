import type { Redis } from "@upstash/redis/cloudflare";

export const STREAM_NS = "cadence:ai:stream";
export const CHUNKS_TTL_S = 5 * 60;
export const CLOSE_GRACE_S = 60;
export const ABORT_TTL_S = 60 * 10;
export const STREAM_MAXLEN = 5000;
export const FRAME_FIELD = "f";

const FLUSH_MS = 100;
const FLUSH_BYTES = 16 * 1024;
const TAIL_IDLE_MS = 200;
const SILENT_PRODUCER_MS = 60_000;

export type StreamState = "active" | "done" | "aborted" | "error";

export type StreamMeta = {
    conversationId: string;
    userId: string;
    messageId: string;
    model: string;
};

export const keys = (userKey: string, sid: string) => {
    const base = `${STREAM_NS}:${userKey}:${sid}`;
    return { chunks: `${base}:chunks`, state: `${base}:state`, abort: `${base}:abort`, meta: `${base}:meta` };
};

function fieldsToObject(raw: unknown): Record<string, string> | null {
    if (!raw) return null;
    if (Array.isArray(raw)) {
        const out: Record<string, string> = {};
        for (let i = 0; i + 1 < raw.length; i += 2) {
            if (typeof raw[i] === "string" && typeof raw[i + 1] === "string") {
                out[raw[i] as string] = raw[i + 1] as string;
            }
        }
        return Object.keys(out).length ? out : null;
    }
    return typeof raw === "object" ? (raw as Record<string, string>) : null;
}

function toStreamEntries(range: unknown): Array<[string, unknown]> {
    if (Array.isArray(range)) {
        return range
            .filter((e): e is [string, unknown] => Array.isArray(e) && typeof e[0] === "string")
            .map((e) => [e[0], e[1]]);
    }
    return range && typeof range === "object" ? Object.entries(range as Record<string, unknown>) : [];
}

export async function openStream(redis: Redis, userKey: string, sid: string, meta: StreamMeta): Promise<void> {
    const k = keys(userKey, sid);
    await redis
        .pipeline()
        .hset(k.meta, meta)
        .set(k.state, "active")
        .expire(k.meta, CHUNKS_TTL_S)
        .expire(k.state, CHUNKS_TTL_S)
        .exec();
}

export async function flushChunks(
    redis: Redis,
    userKey: string,
    sid: string,
    blob: string,
): Promise<{ abortRequested: boolean }> {
    const k = keys(userKey, sid);
    const res = await redis
        .pipeline()
        .xadd(
            k.chunks,
            "*",
            { [FRAME_FIELD]: blob },
            { trim: { type: "MAXLEN", threshold: STREAM_MAXLEN, comparison: "~" } },
        )
        .expire(k.chunks, CHUNKS_TTL_S)
        .expire(k.state, CHUNKS_TTL_S)
        .get<string | null>(k.abort)
        .exec();
    return { abortRequested: res[res.length - 1] === "1" };
}

export async function closeStream(redis: Redis, userKey: string, sid: string, state: StreamState): Promise<void> {
    const k = keys(userKey, sid);
    await redis
        .pipeline()
        .set(k.state, state)
        .expire(k.chunks, CLOSE_GRACE_S)
        .expire(k.state, CLOSE_GRACE_S)
        .expire(k.meta, CLOSE_GRACE_S)
        .del(k.abort)
        .exec();
}

export type ReadResult = { frames: { id: string; frame: string }[]; state: StreamState | null };

export async function readSince(redis: Redis, userKey: string, sid: string, lastId: string): Promise<ReadResult> {
    const k = keys(userKey, sid);
    const start = lastId === "-" ? "-" : `(${lastId}`;
    const res = await redis.pipeline().xrange(k.chunks, start, "+", 500).get<string | null>(k.state).exec();
    const frames: { id: string; frame: string }[] = [];
    for (const [id, fields] of toStreamEntries(res[0])) {
        const frame = fieldsToObject(fields)?.[FRAME_FIELD];
        if (typeof frame === "string") frames.push({ id, frame });
    }
    return { frames, state: (res[1] as StreamState | null) ?? null };
}

export const requestAbort = (redis: Redis, userKey: string, sid: string) =>
    redis.set(keys(userKey, sid).abort, "1", { ex: ABORT_TTL_S });

export async function isAbortRequested(redis: Redis, userKey: string, sid: string): Promise<boolean> {
    return (await redis.get<string | null>(keys(userKey, sid).abort)) === "1";
}

export async function readMeta(redis: Redis, userKey: string, sid: string): Promise<StreamMeta | null> {
    const obj = fieldsToObject(await redis.hgetall(keys(userKey, sid).meta));
    if (!obj?.userId) return null;
    return { conversationId: obj.conversationId, userId: obj.userId, messageId: obj.messageId, model: obj.model };
}

export async function mirrorChunks(args: {
    stream: ReadableStream<string>;
    redis: Redis;
    userKey: string;
    streamId: string;
    controller: AbortController;
}): Promise<void> {
    const { stream, redis, userKey, streamId, controller } = args;
    const reader = stream.getReader();
    let buf = "";
    let lastFlush = Date.now();
    const flush = async () => {
        if (!buf) return;
        const blob = buf;
        buf = "";
        lastFlush = Date.now();
        const { abortRequested } = await flushChunks(redis, userKey, streamId, blob).catch(() => ({
            abortRequested: false,
        }));
        if (abortRequested) controller.abort(new Error("AI_ABORTED"));
    };
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) buf += value;
            if (buf.length >= FLUSH_BYTES || Date.now() - lastFlush >= FLUSH_MS) await flush();
        }
        await flush();
    } catch {}
}

export function buildResumeStream(redis: Redis, userKey: string, sid: string): ReadableStream<Uint8Array> {
    const enc = new TextEncoder();
    let lastId = "-";
    let lastFrameAt = Date.now();
    return new ReadableStream<Uint8Array>({
        async pull(controller) {
            for (;;) {
                const { frames, state } = await readSince(redis, userKey, sid, lastId);
                for (const { id, frame } of frames) {
                    controller.enqueue(enc.encode(frame));
                    lastId = id;
                    lastFrameAt = Date.now();
                }
                if (frames.length > 0) return;
                if (state !== "active" || Date.now() - lastFrameAt > SILENT_PRODUCER_MS) {
                    controller.close();
                    return;
                }
                await new Promise<void>((resolve) => setTimeout(resolve, TAIL_IDLE_MS));
            }
        },
        cancel() {},
    });
}

export function startAbortWatcher(args: {
    redis: Redis;
    userKey: string;
    streamId: string;
    controller: AbortController;
    intervalMs?: number;
    signal: AbortSignal;
}): void {
    const { redis, userKey, streamId, controller, intervalMs = 1000, signal } = args;
    const tick = async () => {
        if (signal.aborted) return;
        try {
            if (await isAbortRequested(redis, userKey, streamId)) {
                controller.abort(new Error("AI_ABORTED"));
                return;
            }
        } catch {}
        if (!signal.aborted) setTimeout(tick, intervalMs);
    };
    setTimeout(tick, intervalMs);
}
