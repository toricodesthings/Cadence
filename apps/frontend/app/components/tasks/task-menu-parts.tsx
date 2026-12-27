import { useEffect, useRef } from "react";
import { Skeleton } from "../primitives/Skeleton";
import { MENU_SEPARATOR } from "../primitives/menu-styles";
import { lazyWarm } from "../shared/lazy-named";

const SEPARATOR = "separator";
const SEGMENTS = "segments";
const MAIN_ROWS = ["w-24", "w-24", "w-28"];
const EDIT_ROWS = ["w-20", "w-16", "w-20"];
const FULL_ROWS = [
    ...MAIN_ROWS,
    SEPARATOR,
    SEGMENTS,
    SEGMENTS,
    "w-12",
    "w-28",
    SEPARATOR,
    ...EDIT_ROWS,
    "w-24",
    SEPARATOR,
    "w-28",
];
const HOLDING_ROWS = ["w-24", "w-24", "w-20", "w-16", "w-28", SEPARATOR, "w-28"];
const SHORT_ROWS = [...EDIT_ROWS, SEPARATOR, "w-28"];

function MenuRowSkeleton({ row }: { row: string }) {
    if (row === SEPARATOR) return <div className={MENU_SEPARATOR} />;
    if (row === SEGMENTS)
        return (
            <div className="px-2 pb-1.5">
                <Skeleton className="mx-1 mb-2 mt-3 h-[15px] w-16 rounded" />
                <Skeleton className="h-10" />
            </div>
        );
    return (
        <div className="flex h-[42.5px] items-center gap-2 px-3">
            <Skeleton className="size-4 shrink-0 rounded" />
            <Skeleton className={`h-3.5 rounded ${row}`} />
        </div>
    );
}

function MenuSkeleton({ rows }: { rows: string[] }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const menu = ref.current?.closest<HTMLElement>("[role=menu]");
        return () => {
            if (menu && document.activeElement === menu && menu.matches(":focus-visible"))
                menu.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
        };
    }, []);
    return (
        <div ref={ref} role="status" aria-label="Loading actions">
            {rows.map((row, i) => (
                <MenuRowSkeleton key={i} row={row} />
            ))}
        </div>
    );
}

export const TaskMenuItems = lazyWarm(
    () => import("./TaskMenuItems"),
    "TaskMenuItems",
    ({ holdingContext }: { holdingContext?: boolean }) => (
        <MenuSkeleton rows={holdingContext ? HOLDING_ROWS : FULL_ROWS} />
    ),
);
export const TaskQuickActions = lazyWarm(
    () => import("./TaskMenuItems"),
    "TaskQuickActions",
    () => <MenuSkeleton rows={SHORT_ROWS} />,
);
