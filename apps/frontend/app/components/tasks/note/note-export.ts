import { toast } from "sonner";
import { hasNativeSaveAs, saveTextAs } from "../../../platform/desktop-shell";

export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const area = document.createElement("textarea");
            area.value = text;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            // oxlint-disable-next-line typescript/no-deprecated -- the only copy left when the clipboard API is refused
            const ok = document.execCommand("copy");
            area.remove();
            return ok;
        } catch {
            return false;
        }
    }
}

export function copyNote(text: string, done = "Note copied", failed = "Couldn’t copy") {
    void copyText(text).then((ok) => toast[ok ? "success" : "error"](ok ? done : failed));
}

export function downloadMarkdown(text: string, name: string) {
    const safe =
        name
            .trim()
            .replace(/[^\p{L}\p{N}\-_ ]+/gu, "")
            .replace(/\s+/g, "-")
            .slice(0, 60) || "note";
    if (!hasNativeSaveAs()) return browserDownload(text, `${safe}.md`);
    void saveTextAs(`${safe}.md`, text).catch(() => toast.error("Couldn’t save the file. Your text is still here."));
}

function browserDownload(text: string, fileName: string) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
