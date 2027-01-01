import { startTransition, useEffect, useState, type ReactNode } from "react";
import { revealing } from "./Loading";
import { flyMs } from "./loading/flight";

const SHORTEST_ROW_PX = 48;
const ROWS_PER_STEP = 6;

let arrived = false;
const arrival = revealing
    .then(() => new Promise<void>((done) => setTimeout(done, flyMs() + 50)))
    .then(() => {
        arrived = true;
    });

const linkMayPointAtRow = () => location.search !== "";
const firstLimit = () =>
    arrived || !screen.height || linkMayPointAtRow() ? Infinity : Math.ceil(screen.height / SHORTEST_ROW_PX);

export function FirstRows({ children: rows }: { children: ReactNode[] }) {
    const [limit, setLimit] = useState(firstLimit);
    const total = rows.length;
    useEffect(() => {
        if (limit === Infinity) return;
        let mounted = true;
        void arrival.then(() => {
            if (!mounted) return;
            const next = limit + ROWS_PER_STEP;
            startTransition(() => setLimit(next < total ? next : Infinity));
        });
        return () => {
            mounted = false;
        };
    }, [limit, total]);
    return limit < total ? rows.slice(0, limit) : rows;
}
