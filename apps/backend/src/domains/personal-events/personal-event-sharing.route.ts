import { Hono } from "hono";
import type { AppEnv } from "../../platform/types";
import { uuidParamSchema } from "@cadence/contracts/common";
import { listMemberParamSchema } from "@cadence/contracts/sharing";
import { withCallerRls } from "../../platform/rls";
import { eventAccess, requireOwner } from "../../platform/list-access";
import { apiValidator } from "../../platform/validation";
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
    .post("/:id/invites", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");
        const { token, expiresAt } = await withCallerRls(c, async (tx, userId) => {
            requireOwner(await eventAccess(tx, userId, id), "event");
            return createInvite(tx, userId, { eventId: id }, "edit");
        });
        return inviteCreated(c, token, expiresAt);
    })

    .get("/:id/people", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");
        return peopleResponse(c, async (tx, userId) => {
            await eventAccess(tx, userId, id);
            return eventPeople(tx, id);
        });
    })

    .delete("/:id/invites", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");
        return resetInvitesResponse(c, (tx, userId) => eventAccess(tx, userId, id), { eventId: id }, "event");
    })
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
    .delete("/:id/members", apiValidator("param", uuidParamSchema), async (c) => {
        const { id } = c.req.valid("param");
        return stopSharingResponse(
            c,
            (tx, userId) => eventAccess(tx, userId, id),
            (tx, userId, access) => stopSharingEvent(tx, userId, access),
            { type: "event" },
            "event",
        );
    });
