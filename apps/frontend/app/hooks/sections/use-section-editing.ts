import { useCreateSection, useDeleteSection, useSections, useUpdateSection } from "./use-sections";
import { useSectionReorder } from "./use-section-reorder";

export function useSectionEditing(projectId?: string | null) {
    const { data: sections = [] } = useSections(projectId);
    return {
        sections,
        createSection: useCreateSection(projectId),
        updateSection: useUpdateSection(projectId),
        deleteSection: useDeleteSection(projectId),
        reorder: useSectionReorder(projectId, sections),
    };
}
