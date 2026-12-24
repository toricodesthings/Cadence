import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useApiClient } from "../auth/use-api-client";
import { useProjects } from "../projects/use-projects";
import { isOwnList } from "./use-list-access";
import { listPeopleQuery } from "./use-list-people";

type Project = NonNullable<ReturnType<typeof useProjects>["data"]>[number];

function rememberAccess(accessMap: Map<string, string>, project: Project) {
    const wasAccess = accessMap.get(project.id);
    const nowOwn = isOwnList(project);
    accessMap.set(project.id, nowOwn ? "owner" : (project.access ?? "view"));
    return { wasAccess, nowOwn };
}

function rememberMembers(known: Map<string, Set<string>>, project: Project) {
    const members = (project.members ?? []).map((member) => member.userId);
    const before = known.get(project.id);
    known.set(project.id, new Set([...(before ?? []), ...members]));
    return { members, before };
}

const becameOwner = (first: boolean, wasAccess: string | undefined) =>
    !first && Boolean(wasAccess) && wasAccess !== "owner";

export function useJoinAnnouncements() {
    const { data: projects } = useProjects();
    const queryClient = useQueryClient();
    const client = useApiClient();
    const seen = useRef<Map<string, Set<string>> | null>(null);
    const prevAccess = useRef<Map<string, string> | null>(null);

    useEffect(() => {
        if (!projects) return;
        const first = !seen.current;
        const known = (seen.current ??= new Map());
        const accessMap = (prevAccess.current ??= new Map());

        for (const project of projects) {
            const { wasAccess, nowOwn } = rememberAccess(accessMap, project);

            if (!nowOwn) continue;

            const { members, before } = rememberMembers(known, project);

            if (becameOwner(first, wasAccess)) {
                void queryClient.fetchQuery(listPeopleQuery(client, project)).then(
                    (people) => {
                        const giver = people.find((p) => p.role !== "owner")?.name ?? "Someone";
                        toast.success(`${giver} gave you ${project.name}`);
                    },
                    () => toast.success(`You now own ${project.name}`),
                );
                continue;
            }

            const joined = first ? [] : members.filter((id) => !before?.has(id));
            if (!joined.length) continue;
            void queryClient.fetchQuery(listPeopleQuery(client, project)).then(
                (people) => {
                    for (const id of joined) {
                        const name = people.find((person) => person.userId === id)?.name ?? "Someone";
                        toast.success(`${name} has accepted your list invite`, { description: project.name });
                    }
                },
                () => toast.success("Someone has accepted your list invite", { description: project.name }),
            );
        }
    }, [projects, queryClient, client]);
}
