import { Suspense, useState, type ReactNode } from "react";

export function DeferredMount({ active, children }: { active: boolean; children: ReactNode }) {
    const [opened, setOpened] = useState(active);
    if (active && !opened) setOpened(true);
    return opened ? <Suspense fallback={null}>{children}</Suspense> : null;
}
