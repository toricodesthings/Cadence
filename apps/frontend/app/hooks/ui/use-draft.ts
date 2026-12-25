import { useState } from "react";

export function useDraft(saved: string, id: string) {
    const [state, setState] = useState({ id, saved, draft: saved });
    if (state.id !== id || state.saved !== saved) {
        const untouched = state.id !== id || state.draft.trim() === state.saved.trim();
        setState({ id, saved, draft: untouched ? saved : state.draft });
    }
    const setDraft = (draft: string) => setState((current) => ({ ...current, draft }));
    return [state.draft, setDraft] as const;
}
