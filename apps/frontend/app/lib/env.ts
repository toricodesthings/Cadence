import { log } from "./log";

const DEV_API_BASE_URL = "http://localhost:8787";
const DEV_WEB_APP_BASE_URL = "http://localhost:8788";
const PROD_WEB_APP_BASE_URL = "https://dashboard.cadenceapp.cloud";
const DEV_MISTWOOD_ACCOUNT_URL = "http://localhost:5173";
const PROD_MISTWOOD_ACCOUNT_URL = "https://accounts.mistwood.link";
const DEV_MISTWOOD_ISSUER = "https://ep-bold-unit-beztisnz.neonauth.c-9.us-east-2.aws.neon.tech/accounts/auth";
const PROD_MISTWOOD_ISSUER = "https://ep-bold-hat-behq8bra.neonauth.c-9.us-east-2.aws.neon.tech/accounts/auth";
const DEV_MISTWOOD_DESKTOP_CLIENT_ID = "VbnRwQawCjRymZjueMKpElMEIdeTOlfk";
const DEFAULT_RUNTIME_TARGET = "web";

function requirePublicEnv(name: "VITE_API_BASE_URL", devFallback: string) {
    const configured = (import.meta.env as Record<string, string | undefined>)[name];

    if (configured) {
        return configured;
    }

    if (import.meta.env.DEV) {
        return devFallback;
    }

    throw new Error(`Missing ${name}. Set it in the frontend build environment before creating a production bundle.`);
}

export const RUNTIME_TARGET =
    (import.meta.env.VITE_RUNTIME_TARGET as string | undefined) === "desktop" ? "desktop" : DEFAULT_RUNTIME_TARGET;
export const API_BASE_URL =
    RUNTIME_TARGET === "web" && !import.meta.env.DEV && typeof window !== "undefined"
        ? window.location.origin
        : requirePublicEnv("VITE_API_BASE_URL", DEV_API_BASE_URL);
export const pictureSrc = (src: string | null | undefined) =>
    src?.startsWith("/") ? `${API_BASE_URL}${src}` : (src ?? undefined);
export const WEB_APP_BASE_URL =
    (import.meta.env.VITE_WEB_APP_BASE_URL as string | undefined) ??
    (import.meta.env.DEV ? DEV_WEB_APP_BASE_URL : PROD_WEB_APP_BASE_URL);
export const MISTWOOD_ACCOUNT_URL =
    (import.meta.env.VITE_MISTWOOD_ACCOUNT_URL as string | undefined) ??
    (import.meta.env.DEV ? DEV_MISTWOOD_ACCOUNT_URL : PROD_MISTWOOD_ACCOUNT_URL);
export const MISTWOOD_ISSUER =
    (import.meta.env.VITE_MISTWOOD_ISSUER as string | undefined) ??
    (import.meta.env.DEV ? DEV_MISTWOOD_ISSUER : PROD_MISTWOOD_ISSUER);
export const MISTWOOD_DESKTOP_CLIENT_ID =
    (import.meta.env.VITE_MISTWOOD_DESKTOP_CLIENT_ID as string | undefined) ??
    (import.meta.env.DEV ? DEV_MISTWOOD_DESKTOP_CLIENT_ID : "");
export const MISTWOOD_RESOURCE = "https://api.cadenceapp.cloud";

if (import.meta.env.DEV && typeof window !== "undefined") {
    // oxlint-disable-next-line eslint/no-restricted-globals -- dev-only reachability check
    fetch(`${API_BASE_URL}/health`, { method: "GET" })
        .then((res) => {
            if (!res.ok) {
                log.error(
                    "dev",
                    `API health check returned ${res.status}. Is the backend running, and is VITE_API_BASE_URL (${API_BASE_URL}) right?`,
                );
            }
        })
        .catch(() => {
            log.error(
                "dev",
                `Cannot reach the API at ${API_BASE_URL}. Start the backend or fix VITE_API_BASE_URL in .env.`,
            );
        });
}
