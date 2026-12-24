import { usePersonInList } from "../../hooks/sharing/use-list-people";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { PersonAvatar } from "./PersonAvatar";

export function personAttributionLabel(verb: "Created" | "Edited", name: string | null | undefined, former: boolean) {
    return former ? `${verb} by a former member` : name ? `${verb} by ${name}` : `${verb} by someone in this list`;
}

type CreditedTask = {
    projectId: string | null;
    userId?: string;
    createdBy?: string | null;
    updatedBy?: string | null;
};

const subjectOf = (task: CreditedTask, verb: "Created" | "Edited") =>
    verb === "Edited" ? task.updatedBy : task.createdBy;

function onlyCreatorEdited(task: CreditedTask, listOwnerId: string | undefined) {
    const creatorId = task.createdBy ?? task.userId ?? listOwnerId;
    return !task.updatedBy || task.updatedBy === creatorId;
}

export function CreatedBy({
    task,
    verb = "Created",
    size = 18,
}: {
    task: CreditedTask;
    verb?: "Created" | "Edited";
    size?: 16 | 18;
}) {
    const access = useTaskAccess(task);
    const subjectId = subjectOf(task, verb);
    const { person, project, former, loaded } = usePersonInList(task.projectId, subjectId);
    if (!access.isShared || !task.projectId || !loaded) return null;
    if (verb === "Edited" && onlyCreatorEdited(task, project?.userId)) return null;
    return (
        <span className="inline-flex items-center gap-2 text-xs text-twilight-text-soft">
            <PersonAvatar projectId={task.projectId} userId={subjectId} size={size} />
            {personAttributionLabel(verb, person?.name, former)}
        </span>
    );
}
