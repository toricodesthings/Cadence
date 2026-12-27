import { WS_CLOSE } from "@cadence/contracts/constants";
import { verifyAppToken } from "./auth";
import { AppError } from "./errors";
import type { Env } from "../types/env";

export function offeredProtocols(request: Request): string[] {
    return (request.headers.get("Sec-WebSocket-Protocol") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

export function refuseWs(protocol: string, code: number, reason: string): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    server.close(code, reason);
    return new Response(null, {
        status: 101,
        webSocket: client,
        headers: { "Sec-WebSocket-Protocol": protocol },
    });
}

function readOffer(request: Request, expectedProtocol: string): { token: string } | { response: Response } {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return { response: new Response("Expected a WebSocket", { status: 426 }) };
    }
    const [protocol, token] = offeredProtocols(request);
    if (protocol !== expectedProtocol || !token) {
        return { response: new Response("Bad protocol", { status: 400 }) };
    }
    return { token };
}

async function verifySocketToken(
    env: Env,
    token: string,
    expectedProtocol: string,
): Promise<{ ok: true; userId: string } | { ok: false; response: Response }> {
    try {
        const { userId } = await verifyAppToken(env, token, { freshRevocation: true });
        return { ok: true, userId };
    } catch (err) {
        return {
            ok: false,
            response:
                err instanceof AppError && err.statusCode === 401
                    ? refuseWs(expectedProtocol, WS_CLOSE.badToken, "sign in again")
                    : refuseWs(expectedProtocol, WS_CLOSE.error, "unavailable"),
        };
    }
}

type TicketUser = (token: string) => string | Response | null;
type SocketAuth = { ok: true; userId: string; ticketed: boolean } | { ok: false; response: Response };

async function socketUser(
    env: Env,
    token: string,
    expectedProtocol: string,
    ticketUser?: TicketUser,
): Promise<SocketAuth> {
    const ticket = ticketUser?.(token) ?? null;
    if (ticket instanceof Response) return { ok: false, response: ticket };
    if (ticket !== null) return { ok: true, userId: ticket, ticketed: true };
    const verified = await verifySocketToken(env, token, expectedProtocol);
    return verified.ok ? { ...verified, ticketed: false } : verified;
}

export async function authenticateWsRequest(
    request: Request,
    env: Env,
    expectedProtocol: string,
    ticketUser?: TicketUser,
): Promise<SocketAuth> {
    const offer = readOffer(request, expectedProtocol);
    if ("response" in offer) return { ok: false, response: offer.response };

    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    if (env.RATE_LIMITER && !(await env.RATE_LIMITER.limit({ key: ip })).success) {
        return { ok: false, response: refuseWs(expectedProtocol, WS_CLOSE.rateLimited, "slow down") };
    }

    const identity = await socketUser(env, offer.token, expectedProtocol, ticketUser);
    if (!identity.ok) return identity;

    const limitKey = identity.ticketed ? `live:${ip}` : identity.userId;
    if (env.RATE_LIMITER_READ && !(await env.RATE_LIMITER_READ.limit({ key: limitKey })).success) {
        return { ok: false, response: refuseWs(expectedProtocol, WS_CLOSE.rateLimited, "slow down") };
    }
    return identity;
}
