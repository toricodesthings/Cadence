import type { KeyboardEvent } from "react";

export const inlineEditKeys = (cancel: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
        cancel();
        e.currentTarget.blur();
    }
};
