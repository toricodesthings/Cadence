import type { ReactNode } from "react";
import { Pencil, SmilePlus } from "lucide-react";
import { EmojiPickerPopover } from "./EmojiPickerPopover";
import { Swatches, type SwatchOption } from "./Swatches";

function colourHeader({ options, value, onChange }: MarkColour) {
    return (
        <div className="mx-auto w-full max-w-[352px] border-b border-wash/[0.06] p-3">
            <Swatches options={options} value={value} onChange={onChange} />
        </div>
    );
}

type MarkColour = { options: SwatchOption[]; value: string; onChange: (value: string) => void };

const tint = (color: string) => ({
    backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`,
    borderColor: `color-mix(in srgb, ${color} 55%, transparent)`,
});

function markParts(emoji: string | null, colour: MarkColour | undefined) {
    if (!colour) return { label: emoji ? "Change emoji" : "Add an emoji", style: undefined, popover: {} };
    const current = colour.options.find((option) => option.value === colour.value) ?? colour.options[0];
    return {
        label: "Emoji and colour",
        style: tint(current.color),
        popover: { title: "Customize", header: colourHeader(colour) },
    };
}

export function EmojiMarkButton({
    emoji,
    onChange,
    fallback = <SmilePlus size={18} aria-hidden="true" />,
    colour,
}: {
    emoji: string | null;
    onChange: (emoji: string | null) => void;
    fallback?: ReactNode;
    colour?: MarkColour;
}) {
    const { label, style, popover } = markParts(emoji, colour);
    return (
        <EmojiPickerPopover
            emoji={emoji ?? ""}
            onSelect={(next) => onChange(next || null)}
            onClear={() => onChange(null)}
            tip={label}
            {...popover}
        >
            <button
                type="button"
                aria-label={label}
                className="group/emoji relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl pointer-coarse:rounded-full pointer-coarse:[corner-shape:round] pointer-fine:[corner-shape:var(--corner-shape)] border border-wash/[0.06] bg-wash/[0.04] text-xl leading-none text-twilight-text-soft transition-colors hover:border-wash/[0.12]"
                style={style}
            >
                {emoji || fallback}
                <span
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center bg-twilight-void/65 text-twilight-text opacity-0 transition-opacity duration-150 group-hover/emoji:opacity-100 group-focus-visible/emoji:opacity-100"
                >
                    <Pencil size={15} />
                </span>
            </button>
        </EmojiPickerPopover>
    );
}
