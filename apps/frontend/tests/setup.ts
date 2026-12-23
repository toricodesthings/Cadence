import { afterEach, beforeEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { ReadableStream, TransformStream, WritableStream } from "node:stream/web";

// The vmThreads jsdom context does not receive Node's web stream globals.
globalThis.ReadableStream ??= ReadableStream as typeof globalThis.ReadableStream;
globalThis.TransformStream ??= TransformStream as typeof globalThis.TransformStream;
globalThis.WritableStream ??= WritableStream as typeof globalThis.WritableStream;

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
