import { createElement, lazy, Suspense, useState, type ComponentType, type ReactNode } from "react";

export function lazyNamed<K extends string, P extends object>(
    load: () => Promise<Record<K, ComponentType<P>>>,
    name: K,
) {
    return lazy(async () => ({ default: (await load())[name] }));
}

const waiting: (() => Promise<unknown>)[] = [];
let revealed = false;
let warming = false;
export const isWarming = () => warming;

const whenIdle = (run: () => void) =>
    typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 2_000 }) : setTimeout(run, 200);

async function warmNext() {
    const load = waiting.shift();
    if (!load) {
        warming = false;
        return;
    }
    warming = true;
    await load().catch(() => undefined);
    whenIdle(() => void warmNext());
}

export function warmDeferred() {
    revealed = true;
    if (!warming) whenIdle(() => void warmNext());
}

export function warmLater(load: () => Promise<unknown>) {
    waiting.push(load);
    if (revealed) warmDeferred();
}

type BoundaryProps = { children: ReactNode; fallback: ReactNode };
type PropsOf<T> = T extends (props: infer P extends object) => ReactNode ? P : never;

export function lazyWarm<M, K extends keyof M>(
    load: () => Promise<M>,
    name: K,
    Boundary: ComponentType<BoundaryProps> = Suspense,
) {
    type Props = PropsOf<M[K]>;
    let ready: ComponentType<Props> | undefined;
    const fetch = async () => (ready = (await load())[name] as ComponentType<Props>);
    const Later = lazy(async () => ({ default: await fetch() })) as unknown as ComponentType<Props>;
    warmLater(fetch);
    return function Warm(props: Props) {
        const [Shown] = useState<ComponentType<Props>>(() => ready ?? Later);
        const shown = createElement(Shown, props);
        return Shown === Later ? createElement(Boundary, { fallback: null } as BoundaryProps, shown) : shown;
    };
}

export function lazyDialog<M, K extends keyof M>(load: () => Promise<M>, name: K) {
    const Dialog = lazyWarm(load, name);
    return function LaterDialog(props: PropsOf<M[K]> & { open: boolean }) {
        const [opened, setOpened] = useState(props.open);
        if (props.open && !opened) setOpened(true);
        return opened ? createElement(Dialog, props) : null;
    };
}
