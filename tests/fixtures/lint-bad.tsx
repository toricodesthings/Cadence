import { getCurrentWindow } from "@tauri-apps/api/window";

const db = getDbClient(env);
const inline = "current_setting('request.jwt.claims')";
logger.info("auth", "Not A Token", { userId });
toast("bare");

export function Bad({ error }) {
    return (
        <div className="text-[var(--color-lantern)]">
            {error.message}
            <button type="button">
                <Trash2 />
            </button>
            <input type="date" onKeyDown={(e) => e.key === "Enter" && save(e)} />
            {Math.sin(1)}
            {db}
            {inline}
            {getCurrentWindow()}
        </div>
    );
}

/** restates the name */
export function loadAndSave(id: string) {
    return save(id);
}

// shortcut: no cache
export const persist = (id: string) => save(id);
