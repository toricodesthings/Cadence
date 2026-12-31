import { useOnChange } from "../../hooks/core/use-on-change";
import { fitHeight } from "../../lib/utils/dom";
import { useEffect, useRef, useState, type RefObject, type ReactNode } from "react";

export function DetailTitle({
    value,
    onSave,
    onDraftChange,
    children,
    label,
    maxLength,
    textareaRef,
    readOnly = false,
}: {
    value: string;
    onSave: (value: string) => void;
    onDraftChange?: (value: string) => void;
    children?: ReactNode;
    label: string;
    maxLength?: number;
    textareaRef?: RefObject<HTMLTextAreaElement | null>;
    readOnly?: boolean;
}) {
    const [draft, setDraft] = useState(value);
    const localRef = useRef<HTMLTextAreaElement>(null);
    const ref = textareaRef ?? localRef;
    useOnChange(value, () => setDraft(value));
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        let active = true;
        const fit = () => {
            if (!active) return;
            fitHeight(el, Infinity, "0px");
        };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(el);
        void document.fonts?.ready.then(fit);
        return () => {
            active = false;
            observer.disconnect();
        };
    }, [draft, ref]);
    return (
        <section className="shrink-0 rounded-[1.35rem] border border-twilight-border/35 bg-wash/[0.025] px-5 py-4">
            <textarea
                ref={ref}
                data-escape-owner
                rows={1}
                value={draft}
                maxLength={maxLength}
                aria-label={label}
                readOnly={readOnly}
                onChange={(e) => {
                    setDraft(e.target.value);
                    onDraftChange?.(e.target.value);
                }}
                onBlur={() => {
                    const next = draft.trim();
                    if (!next) setDraft(value);
                    else if (next !== value) onSave(next);
                }}
                onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") {
                        e.preventDefault();
                        e.currentTarget.blur();
                    }
                    if (e.key === "Escape") {
                        e.stopPropagation();
                        setDraft(value);
                        onDraftChange?.(value);
                    }
                }}
                className="-mx-1.5 -my-0.5 block min-h-0 w-[calc(100%+0.75rem)] resize-none overflow-hidden rounded-lg bg-transparent px-1.5 py-0.5 font-display text-[1.3rem] font-semibold leading-[1.25] tracking-[-0.025em] text-twilight-text"
            />
            {children}
        </section>
    );
}
