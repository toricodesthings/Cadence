export async function reloadToLatest() {
    const worker = navigator.serviceWorker?.controller;
    if (worker) {
        const channel = new MessageChannel();
        const saved = new Promise((resolve) => {
            channel.port1.onmessage = resolve;
        });
        worker.postMessage({ type: "cadence-refresh-shell" }, [channel.port2]);
        await Promise.race([saved, new Promise((resolve) => setTimeout(resolve, 10_000))]);
    }
    window.location.reload();
}
