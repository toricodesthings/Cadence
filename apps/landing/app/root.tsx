import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import type { Route } from "./+types/root";
import { ButtonLink } from "./components/ButtonLink";
import { HEAD_SCRIPT } from "./lib/intro";
import { SPECULATION_RULES } from "./lib/site";
import appStylesHref from "./app.css?url";
import outfitLatinHref from "@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2?url";
import soraLatinHref from "@fontsource-variable/sora/files/sora-latin-wght-normal.woff2?url";

export const links: Route.LinksFunction = () => [
    { rel: "preload", href: soraLatinHref, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
    { rel: "preload", href: outfitLatinHref, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
    { rel: "stylesheet", href: appStylesHref },
    { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", href: "/cadence-icon.png" },
];

export function Layout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <meta name="color-scheme" content="dark" />
                <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
                <meta name="theme-color" content="#070e1a" />
                <Meta />
                <Links />
                <script type="speculationrules" dangerouslySetInnerHTML={{ __html: SPECULATION_RULES }} />
            </head>
            <body>
                {children}
                <ScrollRestoration />
                <Scripts />
            </body>
        </html>
    );
}

export default function App() {
    return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
    let message = "Something went wrong";
    let details = "An unexpected error occurred.";
    let stack: string | undefined;

    if (isRouteErrorResponse(error)) {
        message = "Error";
        details = error.statusText || details;
    } else if (import.meta.env.DEV && error instanceof Error) {
        details = error.message;
        stack = error.stack;
    }

    return (
        <main className="ambient-backdrop flex min-h-svh flex-col items-center justify-center px-6 text-center">
            <title>{`${message} · Cadence`}</title>
            <h1 className="font-display text-[length:var(--t-xl)] font-semibold tracking-tight text-accent-primary">
                {message}
            </h1>
            <p className="mt-4 text-[length:var(--t-base)] text-twilight-text-soft">{details}</p>
            {stack && (
                <pre className="mt-8 w-full max-w-2xl overflow-x-auto rounded-2xl border border-twilight-border bg-twilight-surface-muted p-4 text-left text-[length:var(--t-xs)] text-twilight-text-soft">
                    <code>{stack}</code>
                </pre>
            )}
            <ButtonLink href="/" variant="ghost" className="mt-8">
                Back to home
            </ButtonLink>
        </main>
    );
}
