import { useId, useState } from "react";
import { ArrowUp, Check, MessageCircleQuestion } from "lucide-react";
import type { ToolIO } from "@cadence/backend";

export type AskQuestion = Partial<ToolIO["ask_user"]["input"]>;

// Several questions go back as one message, each answer on the line of its question.
export function joinAnswers(questions: AskQuestion[], answers: string[]): string {
    if (questions.length === 1) return answers[0] ?? "";
    return questions.map((q, i) => `${q.question} — ${answers[i]}`).join("\n");
}

function OwnAnswer({ onSend, last, initial }: { onSend: (text: string) => void; last: boolean; initial: string }) {
    const [text, setText] = useState(initial);
    const boxId = useId();
    const send = () => {
        if (!text.trim()) return;
        onSend(text.trim());
        setText("");
    };
    return (
        <form
            className="mt-2 flex items-end gap-1.5"
            onSubmit={(event) => {
                event.preventDefault();
                send();
            }}
        >
            <label htmlFor={boxId} className="sr-only">
                Your own answer
            </label>
            <textarea
                id={boxId}
                rows={1}
                value={text}
                placeholder="Or type your own answer"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        send();
                    }
                }}
                className="min-h-11 flex-1 resize-none rounded-xl border border-twilight-border bg-twilight-surface px-3 py-2.5 text-[15px] text-twilight-text placeholder:text-twilight-text-muted pointer-coarse:text-base"
            />
            <button
                type="submit"
                aria-label={last ? "Send answer" : "Next question"}
                disabled={!text.trim()}
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl accent-fill press disabled:cursor-default disabled:opacity-40"
            >
                <ArrowUp size={18} aria-hidden="true" />
            </button>
        </form>
    );
}

function Steps({
    count,
    step,
    answers,
    onPick,
}: {
    count: number;
    step: number;
    answers: string[];
    onPick: (i: number) => void;
}) {
    return (
        <div className="-my-2 mb-0 -ml-2.5 flex items-center" aria-label="Questions">
            {Array.from({ length: count }, (_, i) => (
                <button
                    key={i}
                    type="button"
                    aria-current={i === step ? "step" : undefined}
                    aria-label={`Question ${i + 1} of ${count}${answers[i] ? ", answered" : ""}`}
                    disabled={i > step && !answers[i - 1]}
                    onClick={() => onPick(i)}
                    className="group flex size-11 cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-40"
                >
                    <span
                        className={`flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-[12px] tabular-nums transition-colors ${
                            i === step
                                ? "bg-accent-primary/15 text-accent-primary"
                                : "text-twilight-text-muted group-enabled:group-hover:text-twilight-text"
                        }`}
                    >
                        {answers[i] && i !== step ? <Check size={12} aria-hidden="true" /> : i + 1}
                    </span>
                </button>
            ))}
        </div>
    );
}

export function AskCard({ questions, reply }: { questions: AskQuestion[]; reply?: (text: string) => void }) {
    const [step, setStep] = useState(0);
    const [answers, setAnswers] = useState<string[]>([]);
    const current = questions[Math.min(step, questions.length - 1)] ?? {};
    const options = (current.options ?? []).filter((option) => option?.label);
    const last = step >= questions.length - 1;
    const answer = (text: string) => {
        const next = [...answers];
        next[step] = text;
        setAnswers(next);
        if (last) reply?.(joinAnswers(questions, next));
        else setStep(step + 1);
    };

    if (!reply) {
        return (
            <div className="mt-1 w-full space-y-1.5 rounded-2xl border border-twilight-border bg-twilight-deep/40 px-3.5 py-3">
                {questions.map((q, i) => (
                    <p key={i} className="flex items-start gap-2 text-[15px] text-twilight-text-soft">
                        <MessageCircleQuestion
                            size={16}
                            className="mt-0.5 shrink-0 text-twilight-text-muted"
                            aria-hidden="true"
                        />
                        {q.question}
                    </p>
                ))}
            </div>
        );
    }

    return (
        <div
            role="group"
            aria-label={current.question ?? "Question"}
            className="mt-1 w-full rounded-2xl border border-twilight-border bg-twilight-deep/50 p-3.5"
        >
            {questions.length > 1 ? (
                <Steps count={questions.length} step={step} answers={answers} onPick={setStep} />
            ) : null}
            <p className="text-[15px] leading-snug font-medium text-twilight-text">{current.question}</p>
            <div className="mt-3 flex flex-col gap-1.5">
                {options.map((option, index) => (
                    <button
                        key={`${step}-${index}`}
                        type="button"
                        onClick={() => answer(option.label)}
                        aria-pressed={answers[step] === option.label}
                        className={`flex min-h-11 w-full cursor-pointer flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors press ${
                            answers[step] === option.label
                                ? "border-accent-primary/40 bg-accent-primary/12"
                                : "border-twilight-border bg-twilight-surface hover:bg-twilight-surface-hover"
                        }`}
                    >
                        <span className="text-[15px] text-twilight-text">{option.label}</span>
                        {option.description ? (
                            <span className="text-[13px] text-twilight-text-muted">{option.description}</span>
                        ) : null}
                    </button>
                ))}
            </div>
            <OwnAnswer
                key={step}
                onSend={answer}
                last={last}
                initial={options.some((option) => option.label === answers[step]) ? "" : (answers[step] ?? "")}
            />
        </div>
    );
}
