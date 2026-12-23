import type { KeyboardEvent } from "react";

/** Enter commits (via blur), Escape restores the original and leaves. */
export const inlineEditKeys = (cancel: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
        cancel();
        e.currentTarget.blur();
    }
};
