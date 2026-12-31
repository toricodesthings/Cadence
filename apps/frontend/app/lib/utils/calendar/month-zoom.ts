import { flushSync } from "react-dom";
import { cssSpring, SPRINGS } from "../../constants/motion";

type Box = Pick<DOMRect, "left" | "top" | "width">;

export function mapBox(from: Box, to: Box, stage: Box): string {
    const scale = to.width / from.width;
    const x = to.left - stage.left - scale * (from.left - stage.left);
    const y = to.top - stage.top - scale * (from.top - stage.top);
    return `translate(${x}px, ${y}px) scale(${scale})`;
}

const find = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();

export function monthZoom(month: string, update: () => void): boolean {
    if (!("startViewTransition" in document)) return false;
    const selector = `[data-zoom-month="${month}"]`;
    const root = document.documentElement;
    const before = find(selector);
    if (!before) return false;
    root.dataset.monthZoom = "";
    const transition = document.startViewTransition(() => {
        flushSync(update);
        const after = find(selector);
        const stage = find("[data-zoom-stage]");
        if (!after || !stage) return;
        root.style.setProperty("--month-zoom-old", mapBox(before, after, stage));
        root.style.setProperty("--month-zoom-new", mapBox(after, before, stage));
        root.style.setProperty("--month-zoom-spring", cssSpring(SPRINGS.GLIDE));
    });
    void transition.finished.finally(() => {
        delete root.dataset.monthZoom;
        for (const name of ["old", "new", "spring"]) root.style.removeProperty(`--month-zoom-${name}`);
    });
    return true;
}
