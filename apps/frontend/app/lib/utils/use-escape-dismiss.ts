import { useEffect, type RefObject } from "react";
import { toast } from "sonner";

/** Escape closes a toast that has focus, unless it is mid-save. */
export function useEscapeDismiss(box: RefObject<HTMLElement | null>, id: string | number, saving: boolean) {
    useEffect(() => {
        const node = box.current;
        if (!node) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !saving) toast.dismiss(id);
        };
        node.addEventListener("keydown", onKeyDown);
        return () => node.removeEventListener("keydown", onKeyDown);
    }, [box, id, saving]);
}
