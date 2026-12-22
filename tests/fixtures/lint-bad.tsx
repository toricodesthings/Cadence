// One violation per cadence/* rule added here; tests/tools/oxlint-cadence.test.mjs expects each to be reported.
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
            <input type="date" />
            {Math.sin(1)}
            {db}
            {inline}
            {getCurrentWindow()}
        </div>
    );
}
