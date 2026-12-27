import { createElement, lazy, Suspense, useState, type ComponentType, type ReactNode } from "react";
import { StandInContext } from "../../hooks/ui/use-opener-focus";
import { keepLoading, loadQuietly } from "../../lib/utils/load-part";

export function lazyNamed<K extends string, P extends object>(
    load: () => Promise<Record<K, ComponentType<P>>>,
    name: K,
) {
    return lazy(async () => ({ default: (await keepLoading(load))[name] }));
}

const waiting: (() => Promise<unknown>)[] = [];
let revealed = false;
let warming = false;

const whenIdle = (run: () => void) =>
    typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 2_000 }) : setTimeout(run, 200);

async function warmNext() {
    const load = waiting.shift();
    if (!load) {
        warming = false;
        return;
    }
    warming = true;
    await loadQuietly(load).catch(() => undefined);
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
    Skeleton?: ComponentType<PropsOf<M[K]>>,
    Boundary: ComponentType<BoundaryProps> = Suspense,
) {
    type Props = PropsOf<M[K]>;
    let ready: ComponentType<Props> | undefined;
    const take = (module: M) => (ready = module[name] as ComponentType<Props>);
    const Later = lazy(async () => ({ default: take(await keepLoading(load)) })) as unknown as ComponentType<Props>;
    warmLater(async () => {
        const module = await load();
        return module && take(module);
    });
    return function Warm(props: Props) {
        const [Shown] = useState<ComponentType<Props>>(() => ready ?? Later);
        const shown = createElement(Shown, props);
        if (Shown !== Later) return shown;
        const fallback = Skeleton
            ? createElement(StandInContext.Provider, { value: true }, createElement(Skeleton, props))
            : null;
        return createElement(Boundary, { fallback } as BoundaryProps, shown);
    };
}

export function lazyDialog<M, K extends keyof M>(
    load: () => Promise<M>,
    name: K,
    Skeleton: ComponentType<PropsOf<M[K]> & { open: boolean }>,
) {
    const Dialog = lazyWarm(load, name, Skeleton as ComponentType<PropsOf<M[K]>>);
    return function LaterDialog(props: PropsOf<M[K]> & { open: boolean }) {
        const [opened, setOpened] = useState(props.open);
        if (props.open && !opened) setOpened(true);
        return opened ? createElement(Dialog, props) : null;
    };
}
