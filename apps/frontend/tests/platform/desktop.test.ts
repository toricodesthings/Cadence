import { describe, expect, it } from "vitest";
import { isMatchingOAuthCallback } from "../../app/platform/desktop";

describe("isMatchingOAuthCallback", () => {
    const expectedState = "61827.nonce123";

    it("accepts /callback with the expected state", () => {
        expect(
            isMatchingOAuthCallback(
                new URL(`http://127.0.0.1:61827/callback?code=abc&state=${expectedState}`),
                expectedState,
            ),
        ).toBe(true);
    });

    it("ignores stray loopback hits like /favicon.ico and mismatched or missing state", () => {
        expect(isMatchingOAuthCallback(new URL("http://127.0.0.1:61827/favicon.ico"), expectedState)).toBe(false);
        expect(
            isMatchingOAuthCallback(
                new URL(`http://127.0.0.1:61827/favicon.ico?state=${expectedState}`),
                expectedState,
            ),
        ).toBe(false);
        expect(
            isMatchingOAuthCallback(
                new URL("http://127.0.0.1:61827/callback?code=abc&state=61827.other"),
                expectedState,
            ),
        ).toBe(false);
        expect(isMatchingOAuthCallback(new URL("http://127.0.0.1:61827/callback?code=abc"), expectedState)).toBe(false);
    });
});
