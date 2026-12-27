import { useContext, useEffect, useState } from "react";
import { keepLoading, loadQuietly } from "../../lib/utils/load-part";
import { StartupRenderContext } from "./use-workspace-startup";

export interface LazyModule<T> {
    now: () => T | null;
    load: () => Promise<T>;
}

export function lazyModule<T extends object>(fetch: () => Promise<T>): LazyModule<T> {
    let ready: T | null = null;
    let pending: Promise<T> | null = null;
    return {
        now: () => ready,
        load: () =>
            (pending ??= fetch().then(
                (module) => (ready = module),
                (error: unknown) => {
                    pending = null;
                    throw error;
                },
            )),
    };
}

export function useLazyModule<T extends object>(module: LazyModule<T>, needed: boolean): T | null {
    const [loaded, setLoaded] = useState(module.now);
    const trackRender = useContext(StartupRenderContext);
    useEffect(() => {
        if (!needed || loaded) return;
        let active = true;
        let pending = true;
        const settle = () => {
            if (!pending) return;
            pending = false;
            trackRender(-1);
        };
        trackRender(1);
        void module
            .load()
            .catch(() => {
                settle();
                return keepLoading(module.load, loadQuietly);
            })
            .then((ready) => active && setLoaded(ready))
            .finally(settle);
        return () => {
            active = false;
            settle();
        };
    }, [module, needed, loaded, trackRender]);
    return loaded;
}
