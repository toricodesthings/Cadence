import { and } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { buildTaskWhereClause } from "../../../../src/domains/tasks/tasks.read";

function whereFor(filters: Parameters<typeof buildTaskWhereClause>[1]) {
    return new PgDialect().sqlToQuery(and(...buildTaskWhereClause("user-1", filters, "America/Toronto"))!);
}

describe("task list filtering", () => {
    it("anchors overdue-plus-today on the due day, or the start for timed tasks, bounded by the user's local day", () => {
        const query = whereFor({ state: "ACTIVE", effectiveOnOrBeforeDate: "2026-03-09" });

        expect(query.sql).toContain('"tasks"."due_on" <=');
        expect(query.params).toContain("2026-03-09");
        expect(query.params).toContain("2026-03-10T04:00:00.000Z");
    });

    it("always scopes to the caller", () => {
        expect(whereFor({}).params).toContain("user-1");
    });
});
