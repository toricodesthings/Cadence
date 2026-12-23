import type { CSSProperties } from "react";
import type { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

type Sortable = ReturnType<typeof useSortable>;

export const sortableStyle = ({ transform, transition, isDragging }: Sortable): CSSProperties => ({
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 10 : undefined,
});
