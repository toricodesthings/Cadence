import {
    check,
    customType,
    foreignKey,
    pgPolicy,
    uuid,
    type AnyPgColumn,
    type UpdateDeleteAction,
} from "drizzle-orm/pg-core";
import { sql, type SQL } from "drizzle-orm";

export const timestamptz = customType<{ data: string; driverData: string | Date }>({
    dataType: () => "timestamp with time zone",
    fromDriver: (value) => new Date(value).toISOString(),
});

export const rlsUserId = sql`(select ((current_setting('request.jwt.claims', true))::jsonb ->> 'sub')::uuid)`;

export const rlsUsing = sql`(user_id = ${rlsUserId})`;

export const id = () =>
    uuid("id")
        .default(sql`uuidv7()`)
        .primaryKey();

export const nowTimestamp = (name: string) =>
    timestamptz(name)
        .default(sql`now()`)
        .notNull();

export const createdAt = () => nowTimestamp("created_at");
export const updatedAt = () => nowTimestamp("updated_at");

/** A required key to a parent row that takes this row with it when it goes. */
export const parentId = (name: string, parent: () => AnyPgColumn) =>
    uuid(name).references(parent, { onDelete: "cascade" }).notNull();

type FkColumns = [AnyPgColumn, ...AnyPgColumn[]];

/** A named composite key, so a child row can only point at a parent of the same owner or mode. */
export const compositeFk = (
    name: string,
    columns: FkColumns,
    foreignColumns: FkColumns,
    onDelete: UpdateDeleteAction,
    onUpdate: UpdateDeleteAction = "no action",
) => foreignKey({ name, columns, foreignColumns }).onDelete(onDelete).onUpdate(onUpdate);

export const ownerAccess = (name: string, cond: SQL = rlsUsing) => ({
    rlsPolicy: pgPolicy(`${name}_owner_access`, {
        as: "permissive",
        for: "all",
        using: cond,
        withCheck: cond,
    }),
});

export const linkedUrlCheck = (name: string) =>
    check(
        `${name}_linked_url_check`,
        sql`linked_url IS NULL OR (linked_url LIKE 'https://%' AND length(linked_url) <= 2048)`,
    );

export const memberView = sql`(select cadence_member_lists('view'::share_role))`;
export const memberEdit = sql`(select cadence_member_lists('edit'::share_role))`;

export const memberEventView = sql`(select cadence_member_events('view'::share_role))`;
export const memberEventEdit = sql`(select cadence_member_events('edit'::share_role))`;

export const memberRoutineView = sql`(select cadence_member_routines('view'::share_role))`;
export const memberRoutineEdit = sql`(select cadence_member_routines('edit'::share_role))`;

export const memberTablePolicies = (name: string, fkCol: string, parentTable: string, viewFn: SQL) => {
    const fk = sql.raw(fkCol);
    const parent = sql.raw(parentTable);
    const ownsParent = sql`${fk} IN (SELECT id FROM ${parent} WHERE user_id = ${rlsUserId})`;
    return {
        readPolicy: pgPolicy(`${name}_read`, {
            as: "permissive",
            for: "select",
            using: sql`(user_id = ${rlsUserId} OR ${ownsParent} OR ${fk} IN ${viewFn})`,
        }),
        ownerUpdate: pgPolicy(`${name}_owner_update`, {
            as: "permissive",
            for: "update",
            using: ownsParent,
            withCheck: ownsParent,
        }),
        deletePolicy: pgPolicy(`${name}_delete`, {
            as: "permissive",
            for: "delete",
            using: sql`(user_id = ${rlsUserId} OR ${ownsParent})`,
        }),
    };
};

export const sharedRowPolicies = (name: string, viewFn: SQL, editFn: SQL) => ({
    ...ownerAccess(name),
    memberRead: pgPolicy(`${name}_member_read`, {
        as: "permissive",
        for: "select",
        using: sql`id IN ${viewFn}`,
    }),
    memberUpdate: pgPolicy(`${name}_member_update`, {
        as: "permissive",
        for: "update",
        using: sql`id IN ${editFn}`,
        withCheck: sql`id IN ${editFn}`,
    }),
});
