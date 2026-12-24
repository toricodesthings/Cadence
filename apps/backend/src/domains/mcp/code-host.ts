import type { Env } from "../../types/env";
import type { AgentContext } from "../ai/tools/runtime";

export type CodeSession = {
    userId: string;
    connectionId: string;
    scopes: string[];
    memoryOn: boolean;
    ctx: Omit<AgentContext, "waitUntil">;
};

export const codeHost = (env: Env, userId: string) =>
    env.CODE_MODE!.get(env.CODE_MODE!.idFromName(userId), { locationHint: "enam" });
