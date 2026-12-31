import { LoadingForeground } from "./loading/LoadingForeground";
import { LoadingBackdrop } from "./loading/LoadingBackdrop";
import { startFlight } from "./loading/flight";
import { releaseSceneTextures } from "./loading/release-textures";
import "./loading/loading-tokens.css";
import "./loading/loading-scene.css";
import { lazyWarm, warmDeferred } from "./lazy-named";
import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Request = { title?: string; progress?: number; since: number };
type Snapshot = {
    owner: Request | null;
    title?: string;
    progress?: number;
    slot: HTMLElement | null;
    leaving: boolean;
};

const READ_MS = 400;
const TITLE_MS = 1000;

let requests: Request[] = [];
let slot: HTMLElement | null = null;
let snapshot: Snapshot = { owner: null, slot: null, leaving: false };
const SERVER_SNAPSHOT: Snapshot = { owner: { since: 0 }, slot: null, leaving: false };
const listeners = new Set<() => void>();
let cancelRelease = () => {};
let sceneSince = typeof document !== "undefined" && document.querySelector(".loading-screen") ? 0 : -1;

function currentOwner(last: Request | undefined) {
    return requests.filter((r) => r.title !== undefined).at(-1) ?? requests.at(-1) ?? last ?? null;
}

function shownProgress(owner: Request | null, last: Request | undefined) {
    return owner === last && owner?.progress !== undefined ? 1 : owner?.progress;
}

function publish(last?: Request) {
    const owner = currentOwner(last);
    const progress = shownProgress(owner, last);
    const leaving = !requests.length && owner !== null;
    if (
        owner === snapshot.owner &&
        leaving === snapshot.leaving &&
        owner?.title === snapshot.title &&
        progress === snapshot.progress &&
        slot === snapshot.slot
    )
        return;
    snapshot = { owner, title: owner?.title, progress, slot, leaving };
    listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
const getSnapshot = () => snapshot;
const getServerSnapshot = () => SERVER_SNAPSHOT;
const setSlot = (el: HTMLElement | null) => {
    slot = el;
    publish();
};

let startReveal = () => {};
export const revealing = new Promise<void>((resolve) => (startReveal = resolve));

const leave = (last: Request) => {
    publish(last);
    if (!requests.length) startReveal();
};
const flown = () => {
    if (requests.length) return;
    sceneSince = -1;
    publish();
    releaseSceneTextures();
    warmDeferred();
};

function request(entry: Request) {
    if (sceneSince < 0) sceneSince = performance.now();
    requests = [...requests, entry];
    cancelRelease();
    publish();
    return () => {
        requests = requests.filter((r) => r !== entry);
        if (requests.length) return publish();
        if (entry.progress !== undefined && performance.now() - entry.since > READ_MS) {
            leave(entry);
            return;
        }
        const frame = requestAnimationFrame(() => leave(entry));
        cancelRelease = () => cancelAnimationFrame(frame);
    };
}

export function Loading({ title, progress, children }: { title?: string; progress?: number; children?: ReactNode }) {
    const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    const [entry] = useState<Request>(() => ({ since: performance.now() }));
    useLayoutEffect(() => {
        entry.progress = progress === undefined ? undefined : 0.1 + 0.8 * Math.min(Math.max(progress, 0), 1);
        publish();
    }, [entry, progress]);
    useLayoutEffect(() => {
        entry.title = undefined;
        const release = request(entry);
        if (title === undefined) return release;
        const show = () => {
            entry.title = title;
            publish();
        };
        const wait = TITLE_MS - (performance.now() - sceneSince);
        if (wait <= 0) {
            show();
            return release;
        }
        const timer = setTimeout(show, wait);
        return () => {
            clearTimeout(timer);
            release();
        };
    }, [entry, title]);
    return children && current.slot && current.owner === entry ? createPortal(children, current.slot) : null;
}

export function LoadingHost() {
    const { owner, title, progress, leaving } = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    return owner ? <LoadingScene title={title} progress={progress} leaving={leaving} /> : null;
}

function LoadingScene({ title, progress, leaving }: { title?: string; progress?: number; leaving: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    const fly = useRef<Animation[]>([]);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (fly.current.length) {
            const forward = fly.current[0].playbackRate > 0;
            if (leaving !== forward) fly.current.forEach((anim) => anim.reverse());
        } else if (leaving) fly.current = startFlight(el);
        if (leaving) Promise.all(fly.current.map((anim) => anim.finished)).then(flown, () => undefined);
    }, [leaving]);
    return (
        <div
            ref={ref}
            data-leaving={leaving || undefined}
            inert={leaving || undefined}
            aria-hidden={leaving || undefined}
            className="loading-screen layer-loading-screen fixed inset-0 flex items-center justify-center overflow-hidden"
        >
            <Backdrop />
            <LoadingForeground title={title} progress={progress} slotRef={setSlot} />
        </div>
    );
}

const LaterBackdrop = lazyWarm(() => import("./loading/LoadingBackdrop"), "LoadingBackdrop");

// React leaves the children of a hydrated `dangerouslySetInnerHTML` element alone, so the scene in index.html
// stays on screen without shipping its JavaScript.
const Backdrop = memo(function Backdrop() {
    const ref = useRef<HTMLDivElement>(null);
    const [inPage, setInPage] = useState(() => sceneSince === 0);
    useLayoutEffect(() => {
        if (inPage && !ref.current?.firstChild) setInPage(false);
    }, [inPage]);
    if (import.meta.env.SSR)
        return (
            <div className="contents">
                <LoadingBackdrop />
            </div>
        );
    if (inPage)
        return <div ref={ref} className="contents" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />;
    return (
        <div className="contents">
            <LaterBackdrop />
        </div>
    );
});
