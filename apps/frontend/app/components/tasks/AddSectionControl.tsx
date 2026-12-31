import { useState } from "react";
import { Plus } from "lucide-react";

const STYLES = {
    list: {
        wrap: "mt-4",
        field: "flex items-center gap-2 px-4",
        input: "flex-1 pb-1",
        button: "flex items-center gap-2 text-[12px] text-twilight-text-muted/50 hover:text-twilight-text-muted transition-colors cursor-pointer px-4 py-2",
        icon: 14,
    },
    column: {
        wrap: "",
        field: "bg-twilight-backdrop/20 rounded-2xl border border-twilight-border/40 p-4",
        input: "w-full pb-2",
        button: "w-full h-[60px] rounded-2xl border-2 border-dashed border-twilight-border/30 flex items-center justify-center gap-2 text-[13px] text-twilight-text-muted/50 hover:text-twilight-text-muted hover:border-twilight-border/50 transition-colors cursor-pointer",
        icon: 16,
    },
};

export function AddSectionControl({
    onCreate,
    variant = "list",
}: {
    onCreate: (name: string) => void;
    variant?: keyof typeof STYLES;
}) {
    const style = STYLES[variant];
    const [name, setName] = useState("");
    const [adding, setAdding] = useState(false);

    const finish = (save: boolean) => {
        const trimmed = name.trim();
        if (save && trimmed) onCreate(trimmed);
        setName("");
        setAdding(false);
    };

    return (
        <div className={style.wrap}>
            {adding ? (
                <div className={style.field}>
                    <input
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Section name..."
                        className={`${style.input} bg-transparent text-[13px] text-twilight-text border-b border-twilight-border/40 placeholder:text-twilight-text-muted/40`}
                        onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === "Enter") finish(true);
                            if (e.key === "Escape") finish(false);
                        }}
                        onBlur={() => finish(true)}
                    />
                </div>
            ) : (
                <button type="button" data-add-section-trigger onClick={() => setAdding(true)} className={style.button}>
                    <Plus size={style.icon} />
                    Add section
                </button>
            )}
        </div>
    );
}
