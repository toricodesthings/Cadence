import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const COMPANY = {
    anthropic: "Anthropic",
    deepseek: "DeepSeek",
    google: "Google",
    microsoft: "Microsoft",
    mistralai: "Mistral",
    openai: "OpenAI",
    qwen: "Qwen",
};

test("the privacy page names every model company the API calls", () => {
    const ai = "apps/backend/src/domains/ai";
    const sources = [
        read("apps/backend/wrangler.jsonc"),
        ...[`${ai}/agent.ts`, `${ai}/title/generate-title.ts`].map((file) =>
            read(file)
                .match(/FALLBACK_\w*MODEL = .*/g)
                .join(),
        ),
    ].join();
    const vendors = [...sources.matchAll(/(?:MODEL(?:_BASIC)?"?:? =? ?)"([a-z]+)\//g)].map(([, vendor]) => vendor);
    assert.ok(vendors.length >= 7, "model ids not found");
    const page = read("apps/landing/app/lib/legal/privacy-ai.ts") + read("apps/landing/app/lib/legal/privacy.ts");
    for (const vendor of vendors) assert.ok(page.includes(COMPANY[vendor] ?? vendor), `privacy page omits ${vendor}`);
});
