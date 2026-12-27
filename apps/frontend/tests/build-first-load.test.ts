// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkFirstLoad } from "../build-first-load";

const html = `<link rel="modulepreload" href="/assets/root-a.js">`;
const check = (files: Record<string, string>, limit?: number) => checkFirstLoad(html, (name) => files[name], limit);

describe("first load check", () => {
    it("passes what the page needs and ignores what it imports later", () => {
        expect(check({ "root-a.js": `import("./later.js")`, "later.js": "ZodError" })).toBeGreaterThan(0);
    });

    it("finds zod behind a static import", () => {
        const files = { "root-a.js": `import{a}from"./dep.js";`, "dep.js": `class ZodError {}` };
        expect(() => check(files)).toThrow("dep.js");
    });

    it("refuses a first load over the limit", () => {
        expect(() => check({ "root-a.js": "export const a = 1;" }, 10)).toThrow("over its limit");
    });

    it("refuses a page that names no scripts", () => {
        expect(() => check({})).toThrow("not checked");
    });
});
