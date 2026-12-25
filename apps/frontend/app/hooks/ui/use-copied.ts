import { useState } from "react";

export function useCopied(holdMs = 1500) {
    const [copied, setCopied] = useState(false);
    const copy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            return false;
        }
        setCopied(true);
        window.setTimeout(() => setCopied(false), holdMs);
        return true;
    };
    return { copied, copy };
}
