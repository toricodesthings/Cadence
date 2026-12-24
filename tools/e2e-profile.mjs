// The browser profile `pnpm e2e:login` signs in: the one the Playwright plugin is pinned to.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
export const PIN = "PLAYWRIGHT_MCP_USER_DATA_DIR";

function pinnedProfile() {
    try {
        return JSON.parse(readFileSync(join(ROOT, ".claude/settings.local.json"), "utf8")).env?.[PIN];
    } catch {
        return undefined;
    }
}

const derived = () =>
    join(
        process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"),
        "ms-playwright-mcp",
        `mcp-chrome-${createHash("sha256").update(ROOT).digest("hex").slice(0, 7)}`,
    );

export const PINNED = Boolean(process.env[PIN] ?? pinnedProfile());
export const PROFILE = process.env[PIN] ?? pinnedProfile() ?? derived();
