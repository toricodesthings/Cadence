// Playwright MCP `browser_run_code_unsafe` filename: turns the tab into a touch phone on the
// server's current build. Reused CDP session for gestures: `page.__cdp` (`locator.tap` is unsupported).
// oxlint-disable-next-line no-unused-vars -- MCP wraps the file in parentheses and calls it
async function touchPhone(page) {
    page.setDefaultTimeout(5000);
    page.__cdp ??= await page.context().newCDPSession(page);
    await page.__cdp.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
    });
    await page.__cdp.send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 5,
    });
    if (!page.url().startsWith("http://localhost:8788")) await page.goto("http://localhost:8788/");
    await page.evaluate(async () => {
        for (const worker of await navigator.serviceWorker.getRegistrations()) await worker.unregister();
        for (const key of await caches.keys()) await caches.delete(key);
    });
    await page.reload();
    return page.evaluate(() => ({
        url: location.pathname,
        width: innerWidth,
        touch: matchMedia("(pointer: coarse)").matches,
    }));
}
