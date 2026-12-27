import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { lazyWarm } from "../shared/lazy-named";

function MenuWait() {
    const ref = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        const menu = ref.current?.closest<HTMLElement>("[role=menu]");
        return () => {
            if (menu && document.activeElement === menu && menu.matches(":focus-visible"))
                menu.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
        };
    }, []);
    return (
        <p ref={ref} className="px-3 py-2 text-sm text-twilight-muted/90">
            Loading…
        </p>
    );
}

const MenuPart = ({ children }: { children: ReactNode }) => <Suspense fallback={<MenuWait />}>{children}</Suspense>;

export const TaskMenuItems = lazyWarm(() => import("./TaskMenuItems"), "TaskMenuItems", MenuPart);
export const TaskQuickActions = lazyWarm(() => import("./TaskMenuItems"), "TaskQuickActions", MenuPart);
