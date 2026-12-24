import type { ListPerson } from "@cadence/contracts/sharing";

export function peopleOrMe(
    fetched: ListPerson[] | undefined,
    ownerAlone: boolean,
    me: { id: string; name?: string | null } | undefined,
    image: string | null | undefined,
): ListPerson[] | undefined {
    return (
        fetched ??
        (ownerAlone && me
            ? [{ userId: me.id, name: me.name ?? null, image: image ?? null, pronouns: null, role: "owner" }]
            : undefined)
    );
}
