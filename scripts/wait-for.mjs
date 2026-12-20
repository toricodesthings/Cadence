const urls = process.argv.slice(2);
if (urls.length === 0) throw new Error("usage: node scripts/wait-for.mjs <url>...");
const deadline = Date.now() + 120_000;

async function answers(url) {
    try {
        return (await fetch(url, { signal: AbortSignal.timeout(2_000) })).ok;
    } catch {
        return false;
    }
}

let pending = urls;
while (pending.length > 0 && Date.now() < deadline) {
    const results = await Promise.all(pending.map(answers));
    pending = pending.filter((_, index) => !results[index]);
    if (pending.length > 0) await new Promise((resolve) => setTimeout(resolve, 500));
}

if (pending.length > 0) {
    console.error(`Not ready after 120s: ${pending.join(", ")}. Read the dev log above for the server's error.`);
    process.exit(1);
}
console.log(`Ready: ${urls.join(", ")}`);
