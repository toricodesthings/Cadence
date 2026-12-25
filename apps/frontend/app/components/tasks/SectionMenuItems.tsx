import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pencil, Trash2 } from "lucide-react";
import * as DropdownMenu from "../primitives/DropdownMenu";

export function SectionMenuItems({
    horizontal = false,
    onRename,
    onMove,
    onDelete,
    first,
    last,
}: {
    horizontal?: boolean;
    onRename: () => void;
    onMove?: (by: -1 | 1) => void;
    onDelete?: () => void;
    first?: boolean;
    last?: boolean;
}) {
    const [Back, Forward] = horizontal ? [ArrowLeft, ArrowRight] : [ArrowUp, ArrowDown];
    return (
        <>
            <DropdownMenu.Item onClick={onRename}>
                <Pencil size={14} className="shrink-0 text-twilight-text-muted" />
                Rename
            </DropdownMenu.Item>
            <DropdownMenu.Item disabled={first} onSelect={() => onMove?.(-1)}>
                <Back size={14} className="shrink-0 text-twilight-text-muted" />
                {horizontal ? "Move left" : "Move up"}
            </DropdownMenu.Item>
            <DropdownMenu.Item disabled={last} onSelect={() => onMove?.(1)}>
                <Forward size={14} className="shrink-0 text-twilight-text-muted" />
                {horizontal ? "Move right" : "Move down"}
            </DropdownMenu.Item>
            {onDelete && (
                <>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item onClick={onDelete} className="text-feedback-error focus:text-feedback-error">
                        <Trash2 size={14} className="shrink-0" />
                        {horizontal ? "Delete" : "Delete section"}
                    </DropdownMenu.Item>
                </>
            )}
        </>
    );
}
