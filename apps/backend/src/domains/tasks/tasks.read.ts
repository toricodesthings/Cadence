import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { tracing } from "cloudflare:workers";
import type { EffortEvidenceRow, Task, TaskBatch, TaskBatchFilters, TaskFilters } from "@cadence/contracts/task";
import { addDays, startOfDay, type LocalDate, type Zone } from "@cadence/domain/time";
import { expandScheduleScopedTasks, isScheduleScopedTaskQuery } from "@cadence/domain/task-recurrence";
import { tasks } from "../../db/schema";
import { memberView } from "../../db/schema/columns";
import type { Tx } from "../../types/db";
import { userZone } from "../../platform/user-zone";
import { overlayPersonalReminders, toTask } from "./task-rows";

export const inDayWindow = (from: LocalDate, to: LocalDate, zone: Zone): SQL => {
    const end = startOfDay(addDays(to, 1), zone);
    return or(
        and(isNull(tasks.scheduledStart), gte(tasks.dueDate, from), lte(tasks.dueDate, to)),
        and(gte(tasks.scheduledStart, startOfDay(from, zone)), lt(tasks.scheduledStart, end)),
        and(isNotNull(tasks.recurrenceRule), or(lte(tasks.dueDate, to), lt(tasks.scheduledStart, end))),
    )!;
};

export const onOrBefore = (day: LocalDate, zone: Zone): SQL =>
    or(
        and(isNull(tasks.scheduledStart), lte(tasks.dueDate, day)),
        lt(tasks.scheduledStart, startOfDay(addDays(day, 1), zone)),
    )!;

export const hasNoDay = () => and(isNull(tasks.scheduledStart), isNull(tasks.dueDate))!;

type ReadFilters = TaskFilters & { limit?: number; offset?: number };

export type ReadOptions = { shared?: boolean };

function narrowingConditions(filters: ReadFilters, zone: Zone) {
    const conditions: (SQL<unknown> | undefined)[] = [];
    if (filters.priority !== undefined) {
        conditions.push(eq(tasks.priority, filters.priority));
    }
    if (filters.isPinned !== undefined) {
        conditions.push(eq(tasks.isPinned, filters.isPinned));
    }
    if (filters.effort !== undefined) {
        conditions.push(eq(tasks.effort, filters.effort));
    }
    if (filters.notBeforeBefore !== undefined) {
        conditions.push(or(lte(tasks.notBefore, filters.notBeforeBefore), isNull(tasks.notBefore)));
    }
    if (filters.hasNoDate) {
        conditions.push(hasNoDay());
    }
    if (filters.hasNoProject) {
        conditions.push(isNull(tasks.projectId));
    }
    if (filters.effectiveOnOrBeforeDate) {
        conditions.push(onOrBefore(filters.effectiveOnOrBeforeDate, zone));
    }
    return conditions;
}

export function buildTaskWhereClause(
    userId: string,
    filters: ReadFilters,
    zone: Zone,
    { shared = false }: ReadOptions = {},
): (SQL<unknown> | undefined)[] {
    const conditions: (SQL<unknown> | undefined)[] = [
        shared && filters.state !== "ARCHIVED"
            ? or(eq(tasks.userId, userId), inArray(tasks.projectId, memberView))
            : eq(tasks.userId, userId),
    ];

    if (filters.state) {
        conditions.push(eq(tasks.state, filters.state));
    }
    if (filters.projectId) {
        conditions.push(eq(tasks.projectId, filters.projectId));
    }

    if (filters.from && filters.to) {
        conditions.push(inDayWindow(filters.from, filters.to, zone));
    }

    conditions.push(...narrowingConditions(filters, zone));

    return conditions;
}

const tagLinks = { tags: { columns: { tagId: true as const } } };
const manualOrder = [desc(tasks.isPinned), asc(tasks.orderIndex), asc(tasks.id)];

function finishTaskList(rows: Task[], filters: ReadFilters, zone: Zone) {
    return isScheduleScopedTaskQuery(filters) ? expandScheduleScopedTasks(rows, filters, zone) : rows;
}

export async function readTasks(tx: Tx, userId: string, filters: ReadFilters, opts?: ReadOptions): Promise<Task[]> {
    const zone = await userZone(tx, userId);
    const newestFirst = filters.state === "COMPLETE" || filters.state === "ARCHIVED";
    const rows = await tx.query.tasks.findMany({
        where: and(...buildTaskWhereClause(userId, filters, zone, opts)),
        orderBy: newestFirst ? [desc(tasks.updatedAt), desc(tasks.id)] : manualOrder,
        ...(isScheduleScopedTaskQuery(filters) ? {} : { limit: filters.limit, offset: filters.offset }),
        with: tagLinks,
    });
    const overlaid = await overlayPersonalReminders(tx, userId, rows);
    return finishTaskList(
        overlaid.map(({ tags: links, ...row }) =>
            toTask(
                row,
                links.map((link) => link.tagId),
            ),
        ),
        filters,
        zone,
    );
}

export async function readTaskBatch(
    tx: Tx,
    userId: string,
    queries: TaskBatchFilters,
    opts?: ReadOptions,
): Promise<TaskBatch> {
    const zone = await userZone(tx, userId);
    const filters: ReadFilters[] = queries;
    const predicates = filters.map((filter) => and(...buildTaskWhereClause(userId, filter, zone, opts))!);
    const rows = await tracing.enterSpan("tasks.batch.read", async () =>
        tx.query.tasks.findMany({
            where: or(...predicates),
            orderBy: manualOrder,
            with: tagLinks,
            extras: {
                batchMatches: sql<boolean[]>`json_build_array(${sql.join(predicates, sql`, `)})`
                    .mapWith((value: string | boolean[]) =>
                        typeof value === "string" ? (JSON.parse(value) as boolean[]) : value,
                    )
                    .as("batch_matches"),
            },
        }),
    );
    const overlaid = await overlayPersonalReminders(tx, userId, rows);
    const buckets: Task[][] = filters.map(() => []);
    for (const { tags: links, batchMatches, ...row } of overlaid) {
        const task = toTask(
            row,
            links.map((link) => link.tagId),
        );
        batchMatches.forEach((matches, index) => {
            if (matches) buckets[index].push(task);
        });
    }
    const result: TaskBatch = { tasks: [], lists: [] };
    const indexById = new Map<string, number>();
    filters.forEach((filter, index) => {
        const list = finishTaskList(buckets[index], filter, zone);
        result.lists.push(
            list.map((task) => {
                let taskIndex = indexById.get(task.id);
                if (taskIndex === undefined) {
                    taskIndex = result.tasks.length;
                    result.tasks.push(task);
                    indexById.set(task.id, taskIndex);
                }
                return taskIndex;
            }),
        );
    });
    return result;
}

const EVIDENCE_LIMIT = 300;

export async function readEffortEvidence(tx: Tx, userId: string) {
    const rows = await tx
        .select({
            id: tasks.id,
            title: tasks.title,
            projectId: tasks.projectId,
            effort: tasks.effort,
            origin: tasks.effortOrigin,
            chosenAt: tasks.effortChosenAt,
        })
        .from(tasks)
        .where(
            and(
                eq(tasks.userId, userId),
                isNotNull(tasks.effortOrigin),
                isNotNull(tasks.effort),
                isNull(tasks.recurrenceRule),
                ne(tasks.state, "ARCHIVED"),
            ),
        )
        .orderBy(desc(tasks.effortChosenAt))
        .limit(EVIDENCE_LIMIT);
    return rows as EffortEvidenceRow[];
}
