import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { repoRelease } from "../../scripts/release-info";

const release = repoRelease();

export default defineConfig({
    plugins: [tailwindcss(), reactRouter()],
    resolve: { tsconfigPaths: true },
    define: { __CADENCE_CHANGELOG__: JSON.stringify(release.changelog) },
});
