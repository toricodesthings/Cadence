export const MAX_WEBSITE = 2048;

export function parseWebsite(input: string): string | null {
    const text = input.trim();
    if (!text || text.length > MAX_WEBSITE || /[\s\p{Cc}]/u.test(text)) return null;
    let url: URL;
    try {
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
        return null;
    }
    const host = url.hostname;
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return null;
    return url.href.length <= MAX_WEBSITE ? url.href : null;
}
