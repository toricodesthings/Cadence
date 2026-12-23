import type { InputHTMLAttributes } from "react";
import type { useTitleDraft } from "../tasks/SubtaskList";
import { inlineEditKeys } from "../../lib/utils/inline-edit-keys";

/** A title turned into a focused, selected text field; blur saves, Escape puts it back. */
export function InlineRenameInput({
    draft,
    onDone,
    ...input
}: InputHTMLAttributes<HTMLInputElement> & { draft: ReturnType<typeof useTitleDraft>; onDone: () => void }) {
    return (
        <input
            {...input}
            type="text"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            value={draft.value}
            onChange={(e) => draft.setValue(e.target.value)}
            onBlur={() => {
                draft.commit();
                onDone();
            }}
            onKeyDown={inlineEditKeys(draft.cancel)}
        />
    );
}
