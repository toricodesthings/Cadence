import React from "react";
import { Columns3, ChevronRight } from "lucide-react";
import * as DropdownMenu from "../primitives/DropdownMenu";
import { useSections } from "../../hooks/sections/use-sections";
import { SectionSubContent } from "./SectionItems";

interface MoveToSectionSubmenuProps {
    currentProjectId: string | null;
    currentSectionId?: string | null;
    onSelect: (sectionId: string | null) => void;
    MenuComponents?: Pick<typeof DropdownMenu, "Sub" | "SubTrigger" | "Portal" | "SubContent" | "Item" | "Separator">;
}

export const MoveToSectionSubmenu: React.FC<MoveToSectionSubmenuProps> = ({
    currentProjectId,
    currentSectionId = null,
    onSelect,
    MenuComponents: Menu = DropdownMenu,
}) => {
    const { data: sections = [] } = useSections(currentProjectId);

    if (sections.length === 0) {
        return null;
    }

    return (
        <Menu.Sub>
            <Menu.SubTrigger className="flex items-center gap-2">
                <Columns3 size={16} />
                <span>Move to section</span>
                <ChevronRight size={14} className="ml-auto text-twilight-text-muted" />
            </Menu.SubTrigger>
            <SectionSubContent
                Menu={Menu}
                sections={sections}
                currentSectionId={currentSectionId}
                onSelect={onSelect}
            />
        </Menu.Sub>
    );
};
