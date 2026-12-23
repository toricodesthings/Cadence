import { afterEach, beforeEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import * as webStreams from "node:stream/web";
import { performance as nodePerformance } from "node:perf_hooks";

// The vmThreads jsdom context lacks these Node globals, and code behind `?.` would skip silently.
for (const name of [
    "ReadableStream",
    "TransformStream",
    "WritableStream",
    "TextDecoderStream",
    "TextEncoderStream",
    "CompressionStream",
    "DecompressionStream",
] as const)
    (globalThis as Record<string, unknown>)[name] ??= webStreams[name];
for (const name of ["mark", "measure"] as const)
    (performance as unknown as Record<string, unknown>)[name] ??= nodePerformance[name].bind(nodePerformance);

beforeEach(() =>
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    ),
);

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (typeof localStorage !== "undefined") localStorage.clear();
});
