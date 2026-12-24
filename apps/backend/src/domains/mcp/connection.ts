import { and, eq, isNull } from "drizzle-orm";
import { mcpConnections } from "../../db/schema";
import type { Env } from "../../types/env";

export type McpProps = { userId: string; connectionId: string };

const DEFAULT_MCP_ORIGIN = "https://mcp.cadenceapp.cloud";

export const mcpOrigin = (env: Env) => (env.MCP_ORIGIN ?? DEFAULT_MCP_ORIGIN).replace(/\/$/, "");

export const liveConnection = (userId: string, connectionId: string) =>
    and(eq(mcpConnections.id, connectionId), eq(mcpConnections.userId, userId), isNull(mcpConnections.revokedAt));
