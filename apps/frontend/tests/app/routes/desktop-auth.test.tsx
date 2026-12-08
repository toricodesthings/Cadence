import { describe, expect, it } from "vitest";
import { validateDesktopCallbackState } from "../../../app/platform/desktop";

describe("desktop OAuth callback state validation", () => {
    it("accepts a matching state prefixed with an allowed loopback port", () => {
        expect(validateDesktopCallbackState("61827.nonce123", "61827.nonce123")).toBe(true);
        expect(validateDesktopCallbackState("61828.nonce456", "61828.nonce456")).toBe(true);
    });

    it("rejects states with a wrong port prefix, missing dot, or mismatched nonce", () => {
        expect(validateDesktopCallbackState("22.nonce123", "22.nonce123")).toBe(false);
        expect(validateDesktopCallbackState("61829.nonce123", "61829.nonce123")).toBe(false);
        expect(validateDesktopCallbackState("61827.wrong", "61827.nonce123")).toBe(false);
        expect(validateDesktopCallbackState("61827", "61827")).toBe(false);
        expect(validateDesktopCallbackState("61827.", "61827.")).toBe(false);
        expect(validateDesktopCallbackState(null, "61827.nonce123")).toBe(false);
    });
});
