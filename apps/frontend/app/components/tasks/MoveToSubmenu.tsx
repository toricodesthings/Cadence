import React from "react";
import { ChevronRight, FolderOpen, Users } from "lucide-react";
import type { Project } from "@cadence/contracts/project";
import * as DropdownMenu from "../primitives/DropdownMenu";
import type { GenericMenu } from "../primitives/menu-styles";
import { useEditableProjects } from "../../hooks/projects/use-own-projects";
import { isSharedList } from "../../hooks/sharing/use-list-access";
import { useSections } from "../../hooks/sections/use-sections";
import { CURRENT, SectionSubContent } from "./SectionItems";

interface MoveToSubmenuProps {
    currentProjectId: string | null;
    currentSectionId?: string | null;
    onSelect: (projectId: string | null, sectionId: string | null) => void;
    hideNoList?: boolean;
    MenuComponents?: GenericMenu;
}

function ListRow({
    Menu,
    project,
    currentProjectId,
    currentSectionId,
    onSelect,
}: { Menu: GenericMenu; project: Project } & Omit<MoveToSubmenuProps, "MenuComponents" | "hideNoList">) {
    const { data: sections = [] } = useSections(project.id);
    const here = currentProjectId === project.id;
    const shared = isSharedList(project);
    if (sections.length === 0)
        return (
            <Menu.Item
                onSelect={() => onSelect(project.id, null)}
                className={`flex items-center gap-2 ${here ? CURRENT : ""}`}
            >
                <span className="truncate">{project.name}</span>
                {shared && <Users aria-hidden size={12} className="ml-auto shrink-0 text-twilight-text-muted" />}
            </Menu.Item>
        );
    return (
        <Menu.Sub>
            <Menu.SubTrigger className={`flex items-center gap-2 ${here ? CURRENT : ""}`}>
                <span className="truncate">{project.name}</span>
                {shared && <Users aria-hidden size={12} className="shrink-0 text-twilight-text-muted" />}
                <ChevronRight aria-hidden size={14} className="ml-auto text-twilight-text-muted" />
            </Menu.SubTrigger>
            <SectionSubContent
                Menu={Menu}
                sections={sections}
                currentSectionId={currentSectionId}
                unsectionedCurrent={here && !currentSectionId}
                onSelect={(sectionId) => onSelect(project.id, sectionId)}
            />
        </Menu.Sub>
    );
}

export const MoveToSubmenu: React.FC<MoveToSubmenuProps> = ({
    currentProjectId,
    currentSectionId = null,
    onSelect,
    hideNoList = false,
    MenuComponents: Menu = DropdownMenu,
}) => {
    const { data: projects = [] } = useEditableProjects();

    return (
        <Menu.Sub>
            <Menu.SubTrigger className="flex items-center gap-2">
                <FolderOpen size={16} />
                <span>Move to list</span>
                <ChevronRight size={14} className="ml-auto text-twilight-text-muted" />
            </Menu.SubTrigger>
            <Menu.Portal>
                <Menu.SubContent>
                    {!hideNoList && (
                        <>
                            <Menu.Item
                                onSelect={() => onSelect(null, null)}
                                className={!currentProjectId ? CURRENT : ""}
                            >
                                No List (Capture)
                            </Menu.Item>
                            <Menu.Separator />
                        </>
                    )}
                    {projects.map((project) => (
                        <ListRow
                            key={project.id}
                            Menu={Menu}
                            project={project}
                            currentProjectId={currentProjectId}
                            currentSectionId={currentSectionId}
                            onSelect={onSelect}
                        />
                    ))}
                </Menu.SubContent>
            </Menu.Portal>
        </Menu.Sub>
    );
};
