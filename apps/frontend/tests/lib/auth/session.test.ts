import { beforeEach, describe, expect, it } from "vitest";
import {
    clearSignInAttempt,
    isWithinSignInLoopCooldown,
    markSignInAttempt,
    SIGN_IN_RETRY_MS,
} from "../../../app/lib/auth/session";

describe("sign-in loop cooldown", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    it("returns false when no sign-in attempt has been recorded", () => {
        expect(isWithinSignInLoopCooldown(1_000_000)).toBe(false);
    });

    it("returns true within SIGN_IN_RETRY_MS and false once the window expires", () => {
        const startedAt = 1_000_000;
        markSignInAttempt(startedAt);

        expect(isWithinSignInLoopCooldown(startedAt)).toBe(true);
        expect(isWithinSignInLoopCooldown(startedAt + SIGN_IN_RETRY_MS - 1)).toBe(true);
        expect(isWithinSignInLoopCooldown(startedAt + SIGN_IN_RETRY_MS)).toBe(false);
    });

    it("returns false after clearing the recorded sign-in attempt", () => {
        const startedAt = 1_000_000;
        markSignInAttempt(startedAt);
        clearSignInAttempt();

        expect(isWithinSignInLoopCooldown(startedAt + 1)).toBe(false);
    });
});
