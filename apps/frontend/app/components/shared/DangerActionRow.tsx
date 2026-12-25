import { Button } from "../primitives/Button";
import { PANEL_TRIGGER } from "./DetailPanelSections";

export function DangerActionRow({
    icon: Icon,
    title,
    hint,
    ariaLabel,
    onClick,
}: {
    icon: React.ElementType;
    title: string;
    hint: string;
    ariaLabel?: string;
    onClick: () => void;
}) {
    return (
        <Button
            variant="ghost"
            size="none"
            type="button"
            aria-label={ariaLabel}
            onClick={onClick}
            className={`${PANEL_TRIGGER} shrink-0 font-normal text-feedback-error`}
        >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-feedback-error/10">
                <Icon size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-twilight-text-muted">{hint}</span>
            </span>
        </Button>
    );
}
