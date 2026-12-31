export const MAX_WEBSITE = 2048;

function readUrl(text: string): URL | null {
    try {
        return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
        return null;
    }
}

const isPublicHost = (host: string) => host.includes(".") && !host.startsWith(".") && !host.endsWith(".");

export function parseWebsite(input: string): string | null {
    const text = input.trim();
    if (!text || text.length > MAX_WEBSITE || /[\s\p{Cc}]/u.test(text)) return null;
    const url = readUrl(text);
    if (!url || url.protocol !== "https:" || url.username || url.password || !isPublicHost(url.hostname)) return null;
    return url.href.length <= MAX_WEBSITE ? url.href : null;
}
