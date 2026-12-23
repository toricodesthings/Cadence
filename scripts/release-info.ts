import { readFileSync } from "node:fs";
import { parseReleaseInfo } from "../packages/domain/src/changelog";

const repoRoot = new URL("../", import.meta.url);

/** The version and changelog both Vite builds bake in. */
export const repoRelease = () =>
    parseReleaseInfo(
        readFileSync(new URL("package.json", repoRoot), "utf8"),
        readFileSync(new URL("CHANGELOG.md", repoRoot), "utf8"),
    );
