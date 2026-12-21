import { lazyNamed } from "./lazy-named";
import type { ReactElement } from "react";
import type { InboxItem } from "@cadence/contracts/inbox";
import type { Habit } from "@cadence/contracts/habit";
import type { LocalDate } from "@cadence/domain/time";
import type { PersonalEvent, SharedEvent } from "@cadence/contracts/personal-event";
import { DetailPanelSkeleton } from "./DetailPanelSkeleton";
import { StartupSuspense } from "./StartupSuspense";

const ClarifySheet = lazyNamed(() => import("../holding/ClarifySheet"), "ClarifySheet");
const TaskEditor = lazyNamed(() => import("../tasks/TaskEditor"), "TaskEditor");
const HabitEditor = lazyNamed(() => import("../habits/HabitEditor"), "HabitEditor");
const CheeringPanel = lazyNamed(() => import("../habits/CheeringPanel"), "CheeringPanel");
const PersonalEventEditor = lazyNamed(() => import("../events/PersonalEventEditor"), "PersonalEventEditor");

type EditorProps = {
    onClose: () => void;
    detailMode?: "peek" | "focus";
    onDetailModeChange?: (mode: "peek" | "focus") => void;
} & (
    | { kind: "capture"; item: InboxItem; onOpenFullEditor?: (taskId: string) => void }
    | { kind: "task"; taskId: string }
    | {
          kind: "habit";
          habit: Habit;
          day?: LocalDate;
          onOpenInRoutines?: () => void;
      }
    | {
          kind: "event";
          event: SharedEvent;
          onChange: (patch: Partial<Omit<PersonalEvent, "id">>) => void;
          onShare?: () => void;
          onDelete: () => void;
          onRemoveFromMyEvents?: () => void;
      }
);

export function EditSidePanel(props: EditorProps) {
    return (
        <StartupSuspense fallback={<DetailPanelSkeleton kind={props.kind} />}>
            <Editor {...props} />
        </StartupSuspense>
    );
}

function Editor(props: EditorProps): ReactElement {
    switch (props.kind) {
        case "capture":
            return <ClarifySheet key={props.item.id} {...props} />;
        case "task":
            return <TaskEditor key={props.taskId} {...props} />;
        case "habit":
            return props.habit.access === "view" ? (
                <CheeringPanel key={props.habit.id} {...props} />
            ) : (
                <HabitEditor key={props.habit.id} {...props} />
            );
        case "event":
            return <PersonalEventEditor key={props.event.id} {...props} />;
    }
}
