import { useState } from "react";
import type { ListPerson } from "@cadence/contracts/sharing";
import type { Project } from "@cadence/contracts/project";
import { useListPeople, usePersonInList } from "../../hooks/sharing/use-list-people";
import { PickerSurface } from "../shared/PickerSurface";
import { ProfileCard } from "./ProfileCard";
import { AvatarFace, type FaceSize } from "./AvatarFace";

export function ProfileFace({
    person,
    userId,
    projectId,
    former = false,
    showRole = true,
    size = 18,
    tip,
    className = "",
}: {
    person: ListPerson | undefined;
    userId: string;
    projectId?: string;
    former?: boolean;
    showRole?: boolean;
    size?: FaceSize;
    tip?: string;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const label = former ? "A former member" : (person?.name ?? "Member");
    const card = (
        <ProfileCard person={person} userId={userId} projectId={projectId} former={former} showRole={showRole} />
    );
    return (
        <PickerSurface
            open={open}
            onOpenChange={setOpen}
            title={label}
            tip={tip ?? card}
            tipCard={!tip}
            contentProps={{ className: "w-72 p-0 overflow-hidden", align: "end" }}
            flush
            trigger={
                <button
                    type="button"
                    aria-label={`${label}, view profile`}
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                    className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] [@media(pointer:coarse)]:p-3 [@media(pointer:coarse)]:-m-3 ${className}`}
                >
                    <AvatarFace person={person} size={size} />
                </button>
            }
        >
            {card}
        </PickerSurface>
    );
}

export function PersonAvatar({
    projectId,
    userId,
    size = 18,
    tip,
    className = "",
}: {
    projectId: string | null | undefined;
    userId: string | null | undefined;
    size?: FaceSize;
    tip?: string;
    className?: string;
}) {
    const { person, project, former } = usePersonInList(projectId, userId);
    if (!project) return null;
    return (
        <ProfileFace
            person={person}
            userId={userId ?? project.userId}
            projectId={project.id}
            former={former}
            size={size}
            tip={tip ?? (former ? "A former member" : (person?.name ?? "Member"))}
            className={className}
        />
    );
}

export function ListOwnerFace({ project, size = 16 }: { project: Project; size?: FaceSize }) {
    const { data: people } = useListPeople(project);
    return <AvatarFace person={people?.find((person) => person.userId === project.userId)} size={size} />;
}
