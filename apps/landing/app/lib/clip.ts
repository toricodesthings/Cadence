const FILES = import.meta.glob<string>("../assets/clips/*", { eager: true, query: "?url", import: "default" });
const file = (name: string) => FILES[`../assets/clips/${name}`];

export type ClipName = "capture" | "plan" | "schedule" | "assistant" | "routines" | "reset";

export const clip = (name: ClipName) => ({
    av1: file(`${name}.av1.mp4`),
    h264: file(`${name}.h264.mp4`),
    poster: file(`${name}-poster.webp`),
});

const AV1 = 'video/mp4; codecs="av01.0.08M.10"';
let codec: Promise<"av1" | "h264"> | undefined;
const pickCodec = () =>
    (codec ??= (
        navigator.mediaCapabilities
            ? navigator.mediaCapabilities
                  .decodingInfo({
                      type: "file",
                      video: { contentType: AV1, width: 1120, height: 840, bitrate: 1_500_000, framerate: 60 },
                  })
                  .then((r) => (r.supported && r.smooth && r.powerEfficient ? ("av1" as const) : ("h264" as const)))
            : Promise.resolve("h264" as const)
    ).catch(() => "h264" as const));

const still = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

type ClipLoad =
    | { kind: "idle" }
    | { kind: "skipped" }
    | { kind: "loading"; controller: AbortController }
    | { kind: "ready"; url: string }
    | { kind: "failed" };

interface ClipEntry {
    seen: boolean;
    load: ClipLoad;
}

const clips = new WeakMap<HTMLVideoElement, ClipEntry>();

const entryOf = (video: HTMLVideoElement): ClipEntry => {
    let entry = clips.get(video);
    if (!entry) {
        entry = { seen: false, load: { kind: "idle" } };
        clips.set(video, entry);
    }
    return entry;
};

const sync = (video: HTMLVideoElement, entry: ClipEntry) => {
    if (entry.load.kind !== "ready") return;
    if (entry.seen) video.play().catch(() => {});
    else video.pause();
};

export function tendClip(video: HTMLVideoElement, near: boolean, seen: boolean) {
    const entry = entryOf(video);
    entry.seen = seen;
    if (near && (entry.load.kind === "idle" || entry.load.kind === "failed")) {
        if (still()) {
            entry.load = { kind: "skipped" };
            return;
        }
        const controller = new AbortController();
        entry.load = { kind: "loading", controller };
        void pickCodec()
            .then((c) => fetch(video.dataset[c]!, { signal: controller.signal }))
            .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
            .then((blob) => {
                if (entry.load.kind !== "loading" || entry.load.controller !== controller) return;
                const url = URL.createObjectURL(blob);
                video.muted = true;
                video.src = url;
                entry.load = { kind: "ready", url };
                sync(video, entry);
            })
            .catch(() => {
                if (entry.load.kind === "loading" && entry.load.controller === controller) {
                    entry.load = { kind: "failed" };
                }
            });
        return;
    }
    sync(video, entry);
}

export function releaseClip(video: HTMLVideoElement) {
    const entry = clips.get(video);
    if (!entry) return;
    if (entry.load.kind === "loading") {
        entry.load.controller.abort();
    } else if (entry.load.kind === "ready") {
        video.pause();
        URL.revokeObjectURL(entry.load.url);
        video.removeAttribute("src");
    }
    entry.seen = false;
    entry.load = { kind: "idle" };
}
