import type { ReactNode } from "react";

export function SettingsPage({ title, children }: { title?: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-10">
            {title && <h2 className="mb-2 text-2xl font-bold text-twilight-text">{title}</h2>}
            {children}
        </div>
    );
}
