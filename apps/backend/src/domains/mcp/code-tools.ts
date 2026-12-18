import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ConnectorTools } from "@cloudflare/codemode";
import { z } from "zod";
import { dropPatterns } from "../ai/tools/index";
import type { PublishedEntry, PublishedTool } from "./server";

export function unwrap(result: CallToolResult): unknown {
    const text = (result.content[0] as { text: string }).text;
    if (result.isError) throw new Error(text);
    return JSON.parse(text);
}

type CreatedTasksResult = { created?: Array<{ taskId: string }> };
type CreatedProjectResult = { projectId: string; name: string };
type CreatedSectionsResult = { sections: Array<{ sectionId: string }> };
type CreatedTagResult = { tagId: string; name: string };
type CreatedHabitResult = { habitId: string; title: string };
type CapturedItemResult = { item: { id: string; rawText: string } };

export const REVERTS: Partial<Record<PublishedTool, (args: unknown, result: unknown) => [PublishedTool, object][]>> = {
    create_tasks: (_a, result) => {
        const r = result as CreatedTasksResult;
        return r.created?.length
            ? [["set_task_state", { taskIds: r.created.map((c) => c.taskId), state: "ARCHIVED" }]]
            : [];
    },
    duplicate_tasks: (_a, result) => {
        const r = result as CreatedTasksResult;
        return r.created?.length
            ? [["set_task_state", { taskIds: r.created.map((c) => c.taskId), state: "ARCHIVED" }]]
            : [];
    },
    create_project: (_a, result) => {
        const r = result as CreatedProjectResult;
        return [["delete_project", { projectId: r.projectId, name: r.name, tasks: "trash" }]];
    },
    create_sections: (_a, result) => {
        const r = result as CreatedSectionsResult;
        return r.sections.map((s) => ["delete_section", { sectionId: s.sectionId }]);
    },
    create_tag: (_a, result) => {
        const r = result as CreatedTagResult;
        return [["delete_tag", { tagId: r.tagId, name: r.name }]];
    },
    create_habit: (_a, result) => {
        const r = result as CreatedHabitResult;
        return [["delete_habit", { habitId: r.habitId, title: r.title }]];
    },
    capture_to_inbox: (_a, result) => {
        const r = result as CapturedItemResult;
        return [["delete_captures", { items: [{ inboxItemId: r.item.id, text: r.item.rawText }] }]];
    },
};

const isDelete = (name: string) => name.startsWith("delete_");

export const callKey = (executionId: string, revert = false) =>
    `cm:${executionId.slice(-36)}:${revert ? "r:" : ""}${crypto.randomUUID()}`;

export function publicOutcome<T extends object>(outcome: T): T {
    const { calls: _calls, ...rest } = outcome as T & { calls?: unknown; logs?: string[] };
    return (rest.logs ? { ...rest, logs: rest.logs.slice(-20) } : rest) as T;
}

export function codeTools(entries: PublishedEntry[]): ConnectorTools {
    const byName = new Map(entries.map((e) => [e.name, e]));
    const tools: ConnectorTools = {};
    for (const entry of entries) {
        const del = isDelete(entry.name);
        const revert = REVERTS[entry.name];
        tools[entry.name] = {
            description: entry.summary,
            inputSchema: dropPatterns(z.toJSONSchema(entry.schema, { io: "input", unrepresentable: "any" })) as never,
            requiresApproval: del,
            execute: async (args, c) =>
                unwrap(
                    await entry.call({
                        ...(args as object),
                        ...(entry.write && { operationKey: callKey(c!.executionId) }),
                        ...(del && { confirm: true }),
                    }),
                ),
            ...(revert && {
                revert: async (args: unknown, result: unknown, c?: { executionId: string }) => {
                    for (const [name, input] of revert(args, result)) {
                        const target = byName.get(name);
                        if (!target) {
                            throw new Error(`Undo requires ${name}, which is not granted by this token's scopes`);
                        }
                        unwrap(
                            await target.call({
                                ...input,
                                operationKey: callKey(c!.executionId, true),
                                ...(isDelete(name) && { confirm: true }),
                            }),
                        );
                    }
                },
            }),
        };
    }
    return tools;
}
