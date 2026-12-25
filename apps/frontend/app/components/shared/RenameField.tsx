import { InlineRenameInput } from "./InlineRenameInput";
import { useTitleDraft } from "../tasks/SubtaskList";

export function RenameField({
    name,
    onRename,
    onDone,
    className,
}: {
    name: string;
    onRename: (next: string) => void;
    onDone: () => void;
    className: string;
}) {
    const draft = useTitleDraft(name, onRename);
    return (
        <InlineRenameInput
            draft={draft}
            onDone={onDone}
            aria-label={`Rename ${name}`}
            className={className}
            onClick={(e) => e.stopPropagation()}
        />
    );
}
