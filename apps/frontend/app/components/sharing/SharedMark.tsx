import { SharedUsersMark } from "./SharedUsersMark";

import type { Task } from "@cadence/contracts/task";
import { useTaskAccess } from "../../hooks/sharing/use-list-access";
import { usePersonInList } from "../../hooks/sharing/use-list-people";

import { AvatarFace } from "./AvatarFace";
import { PersonAvatar } from "./PersonAvatar";

type SharedMarkTask = Pick<Task, "projectId" | "createdBy" | "takenBy">;

export function SharedMark({
    task,
    inList = false,
    interactive = true,
    size = 16,
    className = "",
}: {
    task: SharedMarkTask;
    inList?: boolean;
    interactive?: boolean;
    size?: 16 | 18;
    className?: string;
}) {
    const access = useTaskAccess(task);
    if (!access.isShared || !task.projectId) return null;
    return (
        <SharedMarkContent
            projectId={task.projectId}
            createdBy={task.createdBy}
            takenBy={task.takenBy}
            inList={inList}
            interactive={interactive}
            size={size}
            className={className}
        />
    );
}

function SharedMarkContent({
    projectId,
    createdBy,
    takenBy,
    inList,
    interactive,
    size,
    className,
}: {
    projectId: string;
    createdBy?: string | null;
    takenBy?: string | null;
    inList: boolean;
    interactive: boolean;
    size: 16 | 18;
    className: string;
}) {
    const subjectId = takenBy ?? createdBy;
    const { person, project, former } = usePersonInList(projectId, subjectId);

    const listName = project?.name ?? "Shared list";
    const personName = former ? "a former member" : (person?.name ?? "someone");
    const tip = takenBy
        ? `Shared · ${listName} · ${personName} is doing it`
        : `Shared · ${listName} · added by ${personName}`;

    const avatar = interactive ? (
        <PersonAvatar projectId={projectId} userId={subjectId} size={size} tip={tip} />
    ) : (
        <AvatarFace person={person} size={size} />
    );

    if (inList) {
        return interactive ? (
            <PersonAvatar projectId={projectId} userId={subjectId} size={size} tip={tip} className={className} />
        ) : (
            <AvatarFace person={person} size={size} className={className} />
        );
    }

    return (
        <SharedUsersMark tip={tip} className={className} data-no-dnd="true">
            {avatar}
        </SharedUsersMark>
    );
}
