import { useEscapeDismiss } from "../../lib/utils/use-escape-dismiss";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { DurationReportView, DurationValue } from "@cadence/contracts/memory";
import {
    ABSOLUTE_CHIPS,
    ANSWER_HINT,
    MORE_CHIPS,
    formatMinutes,
    formatValue,
    parseAnswer,
    relativeChips,
    type DurationChip,
} from "@cadence/domain/duration-chips";
import { toastName } from "../../lib/utils/undo-toast";
import { useToastLinger } from "../../hooks/ui/use-toast-linger";

const CHIP =
    "min-h-9 pointer-coarse:min-h-11 cursor-pointer rounded-full border border-accent-primary/30 bg-accent-primary/10 px-3 text-[13px] font-medium text-twilight-text transition-colors hover:bg-accent-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50";
const QUIET =
    "min-h-9 pointer-coarse:min-h-11 cursor-pointer rounded-full px-3 text-[13px] text-twilight-text-muted hover:text-twilight-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50";

type Stage = "relative" | "shorter" | "longer" | "absolute" | "more" | "other";

const point = (minutes: number): DurationValue => ({ kind: "point", minutes });

function OtherDuration({
    text,
    onText,
    disabled,
    pointsOnly,
    onPick,
}: {
    text: string;
    onText: (text: string) => void;
    disabled: boolean;
    pointsOnly: boolean;
    onPick: (value: DurationValue, anchored: boolean) => void;
}) {
    const answer = parseAnswer(text);
    const parsed = pointsOnly && answer?.kind === "range" ? null : answer;
    const hint = pointsOnly && answer ? "One length, for example 90 or 1h30" : ANSWER_HINT;
    return (
        <form
            className="flex flex-wrap items-center gap-1.5"
            onSubmit={(event) => {
                event.preventDefault();
                if (parsed && !disabled) onPick(parsed, false);
            }}
        >
            <input
                autoFocus
                value={text}
                disabled={disabled}
                onChange={(event) => onText(event.target.value)}
                inputMode="text"
                aria-label="How long, for example 1h20, 90 or 30 to 60"
                aria-describedby="duration-hint"
                placeholder="1h20, 90, 30–60…"
                className="min-h-9 pointer-coarse:min-h-11 w-32 rounded-full border border-accent-primary/30 bg-transparent px-3 text-[13px] text-twilight-text outline-none focus-visible:ring-2 focus-visible:ring-accent-primary/50"
            />
            <button
                type="submit"
                disabled={!parsed || disabled}
                className={`${CHIP} disabled:cursor-default disabled:opacity-50`}
            >
                {parsed ? formatValue(parsed) : "Save"}
            </button>
            <span id="duration-hint" className="w-full text-xs text-twilight-text-muted" aria-live="polite">
                {text.trim() && !parsed ? hint : ""}
            </span>
        </form>
    );
}

export function DurationChoices({
    reference,
    onPick,
    onSkip,
    skipLabel = "Skip",
    disabled = false,
    suggested,
    pointsOnly = false,
}: {
    reference: number | null;
    onPick: (value: DurationValue, anchored: boolean) => void;
    onSkip: () => void;
    skipLabel?: string;
    disabled?: boolean;
    suggested?: number;
    pointsOnly?: boolean;
}) {
    const [stage, setStage] = useState<Stage>(reference ? "relative" : "absolute");
    const [text, setText] = useState("");
    const chips = (list: readonly DurationChip[], anchored: boolean) =>
        list.map((c) => (
            <button
                key={c.minutes}
                type="button"
                disabled={disabled}
                onClick={() => onPick(point(c.minutes), anchored)}
                className={CHIP}
            >
                {c.label}
            </button>
        ));
    const step = (label: string, to: Stage) => (
        <button type="button" disabled={disabled} onClick={() => setStage(to)} className={CHIP}>
            {label}
        </button>
    );

    const aboutRight = () =>
        stage === "relative" && reference ? (
            <>
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onPick(point(reference), true)}
                    className={CHIP}
                >
                    About right
                </button>
                {step("Shorter", "shorter")}
                {step("Longer", "longer")}
            </>
        ) : null;
    const toward = (direction: "shorter" | "longer") =>
        stage === direction && reference ? chips(relativeChips(reference, direction), true) : null;
    const absoluteChoices = () => (
        <>
            {suggested ? (
                <button
                    type="button"
                    disabled={disabled}
                    aria-pressed="true"
                    onClick={() => onPick(point(suggested), false)}
                    className={`${CHIP} ring-2 ring-accent-primary/50`}
                >
                    {formatMinutes(suggested)}
                </button>
            ) : null}
            {chips(
                ABSOLUTE_CHIPS.filter((c) => c.minutes !== suggested),
                false,
            )}
            {step("More…", "more")}
        </>
    );

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {aboutRight()}
            {toward("shorter")}
            {toward("longer")}
            {stage === "absolute" ? absoluteChoices() : null}
            {stage === "more" ? (
                <>
                    {chips(MORE_CHIPS, false)}
                    {step("Other", "other")}
                </>
            ) : null}
            {stage === "other" ? (
                <OtherDuration
                    text={text}
                    onText={setText}
                    disabled={disabled}
                    pointsOnly={pointsOnly}
                    onPick={onPick}
                />
            ) : null}
            <button type="button" onClick={onSkip} className={QUIET}>
                {skipLabel}
            </button>
        </div>
    );
}

const ASK_MS = 9_000;
const SAVED_MS = 6_000;

type Phase =
    | { kind: "ask" }
    | { kind: "saving"; value: DurationValue; anchored: boolean }
    | { kind: "error"; value: DurationValue; anchored: boolean }
    | { kind: "saved"; view: DurationReportView }
    | { kind: "change"; view: DurationReportView };

const statusOf = (error: unknown) => (error as { status?: number } | null)?.status;

function PhaseStatus({
    phase,
    onChange,
    onRetry,
    onDismiss,
}: {
    phase: Phase;
    onChange: (view: DurationReportView) => void;
    onRetry: (value: DurationValue, anchored: boolean) => void;
    onDismiss: () => void;
}) {
    return (
        <>
            {phase.kind === "saved" ? (
                <p className="flex flex-wrap items-center gap-x-2 leading-snug">
                    <span>
                        Saved · <span className="font-medium">{formatValue(phase.view)}</span>
                    </span>
                    <button type="button" onClick={() => onChange(phase.view)} className={QUIET}>
                        Change
                    </button>
                </p>
            ) : null}
            {phase.kind === "saving" ? (
                <p className="leading-snug">
                    Saving… · <span className="font-medium">{formatValue(phase.value)}</span>
                </p>
            ) : null}
            {phase.kind === "error" ? (
                <p className="flex flex-wrap items-center gap-x-2 leading-snug">
                    <span>
                        Couldn’t save · <span className="font-medium">{formatValue(phase.value)}</span>
                    </span>
                    <button type="button" onClick={() => onRetry(phase.value, phase.anchored)} className={CHIP}>
                        Retry
                    </button>
                    <button type="button" onClick={onDismiss} className={QUIET}>
                        Skip
                    </button>
                </p>
            ) : null}
        </>
    );
}

export function DurationChips({
    id,
    title,
    reference,
    onShown,
    onSave,
}: {
    id: string | number;
    title: string;
    reference: number | null;
    onShown: () => void;
    onSave: (value: DurationValue, anchored: boolean) => Promise<DurationReportView | null>;
}) {
    const [phase, setPhase] = useState<Phase>({ kind: "ask" });
    const box = useRef<HTMLDivElement>(null);

    const onShownRef = useRef(onShown);
    useEffect(() => {
        onShownRef.current();
    }, []);

    const saving = phase.kind === "saving";
    useEscapeDismiss(box, id, saving);

    const save = async (value: DurationValue, anchored: boolean) => {
        setPhase({ kind: "saving", value, anchored });
        try {
            const view = await onSave(value, anchored);
            if (view) setPhase({ kind: "saved", view });
            else toast.dismiss(id);
        } catch (error) {
            if (statusOf(error) === 409) toast.dismiss(id);
            else setPhase({ kind: "error", value, anchored });
        }
    };

    const waiting = phase.kind === "saving" || phase.kind === "error" || phase.kind === "change";
    useToastLinger(id, box, phase.kind === "saved" ? SAVED_MS : ASK_MS, waiting, phase.kind);

    const name = toastName(title, 40);
    return (
        <div
            ref={box}
            role="group"
            aria-label="How long did it take?"
            className="flex w-full max-w-sm flex-col gap-2 text-sm text-twilight-text"
        >
            <div role="status" aria-live="polite" className="contents">
                <PhaseStatus
                    phase={phase}
                    onChange={(view) => setPhase({ kind: "change", view })}
                    onRetry={(value, anchored) => void save(value, anchored)}
                    onDismiss={() => toast.dismiss(id)}
                />
            </div>
            {phase.kind === "ask" || phase.kind === "change" ? (
                <>
                    <p className="leading-snug">
                        How long did <span className="font-medium">{name}</span> take?
                        {reference && phase.kind === "ask" ? (
                            <>
                                {" "}
                                About <span className="font-medium">{formatMinutes(reference)}</span>?
                            </>
                        ) : null}
                    </p>
                    <DurationChoices
                        reference={reference}
                        skipLabel={phase.kind === "ask" ? "Skip" : "Cancel"}
                        onSkip={() =>
                            phase.kind === "ask" ? toast.dismiss(id) : setPhase({ kind: "saved", view: phase.view })
                        }
                        onPick={(value, anchored) => void save(value, anchored)}
                    />
                </>
            ) : null}
        </div>
    );
}
