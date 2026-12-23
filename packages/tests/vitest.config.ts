import { defineConfig } from "vitest/config";

// The default module cache is shared with the other packages, and parallel runs delete each other's files (ENOENT).
export default defineConfig({ test: { fsModuleCache: false } });
