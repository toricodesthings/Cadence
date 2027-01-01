import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Builder, By, Capabilities, until } from "selenium-webdriver";

const application = fileURLToPath(
    new URL(
        `../../src-tauri/target/debug/cadence-desktop${process.platform === "win32" ? ".exe" : ""}`,
        import.meta.url,
    ),
);

let driver;
let tauriDriver;
const launched = [];

before(
    async () => {
        const nativeDriver = process.env.TAURI_NATIVE_DRIVER;
        tauriDriver = spawn("tauri-driver", nativeDriver ? ["--native-driver", nativeDriver] : [], {
            stdio: ["ignore", "inherit", "inherit"],
        });
        await waitForWebDriverServer();

        const capabilities = new Capabilities();
        capabilities.set("tauri:options", { application });
        capabilities.setBrowserName("wry");
        driver = await new Builder().usingServer("http://127.0.0.1:4444/").withCapabilities(capabilities).build();

        await waitForBridge();
    },
    { timeout: 120000 },
);

after(async () => {
    await driver?.quit().catch(() => {});
    for (const child of [...launched, tauriDriver]) child?.kill();
});

describe("Cadence desktop smoke suite", () => {
    it("boots the shared frontend in desktop runtime", async () => {
        assert.match(await driver.getTitle(), /Cadence/);
    });

    it("renders the signed-out and auth-error states on /auth/sign-in", async () => {
        const startedAt = performance.now();
        // A signed-out start redirects here by itself and cancels a navigation made before it.
        await driver.wait(
            async () => (await driver.executeScript("return location.pathname;")) === "/auth/sign-in",
            15000,
            "Cadence did not open sign-in when signed out.",
        );

        await navigateTo("/auth/sign-in?signed_out=1");
        const signedOutHeading = await driver.wait(
            until.elementLocated(By.xpath('//h1[contains(., "You\'re signed out")]')),
            15000,
        );
        assert.match(await signedOutHeading.getAttribute("textContent"), /You're signed out/);

        await navigateTo("/auth/sign-in?auth_error=STATE");
        const errorHeading = await driver.wait(
            until.elementLocated(By.xpath('//h1[contains(., "Sign-in didn\'t finish")]')),
            15000,
        );
        assert.match(await errorHeading.getAttribute("textContent"), /Sign-in didn't finish/);

        const elapsed = Math.round(performance.now() - startedAt);
        assert.ok(elapsed < 10000, `Sign-in screens took ${elapsed} ms to show.`);
    });

    it("uses native HTTP transport for API health checks", async () => {
        const health = await callBridge("healthCheck");
        assert.equal(health.ok, true);
        assert.equal(health.status, 200);
        assert.equal(health.data.data.status, "ok");
    });

    it("fetches Mistwood OIDC discovery through native HTTP transport", async () => {
        assert.equal(await callBridge("authFetchStatus"), 200);
    });

    it("round-trips the native store", async () => {
        assert.equal(await callBridge("storeRoundTrip", "e2e-probe"), "e2e-probe");
    });

    it("reads notification permission", async () => {
        assert.ok(["default", "granted", "denied"].includes(await callBridge("getNotificationPermission")));
    });

    it(
        "checks for updates without error",
        { skip: process.platform === "linux" && "releases ship Windows only: latest.json has no Linux entry" },
        async () => {
            const update = await callBridge("checkForUpdates");
            assert.equal(update.error, undefined);
        },
    );
});

async function waitForWebDriverServer() {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
        if (
            await fetch("http://127.0.0.1:4444/status").then(
                (r) => r.ok,
                () => false,
            )
        )
            return;
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("tauri-driver did not become ready on http://127.0.0.1:4444.");
}

function waitForBridge() {
    return driver.wait(
        () => driver.executeScript("return window.__CADENCE_DESKTOP_E2E__?.runtimeTarget === 'desktop';"),
        20000,
        "Cadence desktop test bridge did not become available.",
    );
}

async function navigateTo(route) {
    await driver.executeScript("location.assign(arguments[0]);", route);
    await driver.wait(
        async () => (await driver.executeScript("return location.pathname + location.search;")) === route,
        15000,
        `Cadence did not navigate to ${route}.`,
    );
    await waitForBridge();
}

function callBridge(method, ...args) {
    return driver.executeScript("return window.__CADENCE_DESKTOP_E2E__[arguments[0]](...arguments[1]);", method, args);
}
