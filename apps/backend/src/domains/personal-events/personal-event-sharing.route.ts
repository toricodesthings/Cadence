import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { listMemberParamSchema } from "@cadence/contracts/sharing";
import { withCallerRls } from "../../platform/rls";
import { eventAccess, requireOwner } from "../../platform/list-access";
import { apiValidator, idParam } from "../../platform/validation";
import {
    createInvite,
    eventPeople,
    inviteCreated,
    peopleResponse,
    removeEventMember,
    removeMemberResponse,
    resetInvitesResponse,
    stopSharingEvent,
    stopSharingResponse,
} from "../sharing/sharing.service";

export const personalEventSharingRoutes = new Hono<AppEnv>()
    .post("/:id/invites", idParam, async (c) => {
        const { id } = c.req.valid("param");
        const { token, expiresAt } = await withCallerRls(c, async (tx, userId) => {
            requireOwner(await eventAccess(tx, userId, id), "event");
            return createInvite(tx, userId, { eventId: id }, "edit");
        });
        return inviteCreated(c, token, expiresAt);
    })

    .get("/:id/people", idParam, (c) => peopleResponse(c, c.req.valid("param").id, eventAccess, eventPeople))

    .delete("/:id/invites", idParam, (c) => resetInvitesResponse(c, c.req.valid("param").id, eventAccess, "event"))
    .delete("/:id/members/:userId", apiValidator("param", listMemberParamSchema), async (c) => {
        const { id, userId: memberId } = c.req.valid("param");
        return removeMemberResponse(
            c,
            memberId,
            (tx, userId) => eventAccess(tx, userId, id),
            (tx, access) => removeEventMember(tx, access, memberId),
            { type: "event" },
            "event",
        );
    })
    .delete("/:id/members", idParam, async (c) => {
        const { id } = c.req.valid("param");
        return stopSharingResponse(
            c,
            (tx, userId) => eventAccess(tx, userId, id),
            (tx, userId, access) => stopSharingEvent(tx, userId, access),
            { type: "event" },
            "event",
        );
    });
