import { useMemo } from "react";
import type { Task } from "@cadence/contracts/task";
import { accessOf, isOwnList, isSharedList, type ListAccessInfo } from "@cadence/domain/sharing";
import { useProjects } from "../projects/use-projects";

export { accessOf, isOwnList, isSharedList, type ListAccessInfo };

export function useListAccess(projectId: string | null | undefined): ListAccessInfo {
    const { data: projects } = useProjects();
    const project = projectId ? projects?.find((entry) => entry.id === projectId) : undefined;
    return useMemo(() => accessOf(project), [project]);
}

export function useTaskAccess(task: Pick<Task, "projectId"> | undefined): ListAccessInfo {
    return useListAccess(task?.projectId);
}
