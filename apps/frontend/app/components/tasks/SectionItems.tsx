import type { GenericMenu } from "../primitives/menu-styles";

export const CURRENT = "bg-white/[0.04] text-accent-primary";

/** The opened half of a move submenu: "Unsectioned" and each section. */
export function SectionSubContent({
    Menu,
    sections,
    currentSectionId,
    unsectionedCurrent = !currentSectionId,
    onSelect,
}: {
    Menu: Pick<GenericMenu, "Portal" | "SubContent" | "Item" | "Separator">;
    sections: ReadonlyArray<{ id: string; name: string }>;
    currentSectionId?: string | null;
    unsectionedCurrent?: boolean;
    onSelect: (sectionId: string | null) => void;
}) {
    return (
        <Menu.Portal>
            <Menu.SubContent>
                <Menu.Item onSelect={() => onSelect(null)} className={unsectionedCurrent ? CURRENT : ""}>
                    Unsectioned
                </Menu.Item>
                <Menu.Separator />
                {sections.map((section) => (
                    <Menu.Item
                        key={section.id}
                        onSelect={() => onSelect(section.id)}
                        className={currentSectionId === section.id ? CURRENT : ""}
                    >
                        {section.name}
                    </Menu.Item>
                ))}
            </Menu.SubContent>
        </Menu.Portal>
    );
}
