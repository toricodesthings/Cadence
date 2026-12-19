import { readFileSync } from "node:fs";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { parseReleaseInfo } from "@cadence/domain/changelog";

const repoRoot = new URL("../../", import.meta.url);
const release = parseReleaseInfo(
    readFileSync(new URL("package.json", repoRoot), "utf8"),
    readFileSync(new URL("CHANGELOG.md", repoRoot), "utf8"),
);

export default defineConfig({
    plugins: [tailwindcss(), reactRouter()],
    resolve: { tsconfigPaths: true },
    define: { __CADENCE_CHANGELOG__: JSON.stringify(release.changelog) },
});
