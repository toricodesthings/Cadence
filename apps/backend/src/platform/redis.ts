import { Redis } from "@upstash/redis/cloudflare";
import { logger } from "./log";
import type { Env } from "../types/env";

const redisClients = new Map<string, Redis>();

function buildRedisClient(env: Env): Redis | null {
    const url = env.UPSTASH_REDIS_REST_URL?.trim();
    const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
    if (!url || !token) return null;
    if (!url.startsWith("https://")) {
        logger.error("ai", "redis_insecure_url", {});
        return null;
    }
    const key = `${url}\0${token}`;
    let client = redisClients.get(key);
    if (!client) {
        if (redisClients.size >= 8) redisClients.clear();
        client = new Redis({
            url,
            token,
            automaticDeserialization: false,
            enableAutoPipelining: true,
            retry: { retries: 2, backoff: (n) => 50 * 2 ** n },
        });
        redisClients.set(key, client);
    }
    return client;
}

export function getRedis(env: Env): Redis | null {
    return buildRedisClient(env);
}

export function getRateLimitRedis(env: Env): Redis | null {
    return buildRedisClient(env);
}
