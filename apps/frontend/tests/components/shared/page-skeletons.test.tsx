import type { ReactElement } from "react";
import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RoutinesMonthSkeleton, RoutinesWeekSkeleton } from "../../../app/components/habits/RoutinesSkeleton";
import { EventsSkeleton } from "../../../app/components/events/EventsSkeleton";
import {
    ScheduleDaySkeleton,
    ScheduleMonthSkeleton,
    ScheduleWeekSkeleton,
    ScheduleYearSkeleton,
} from "../../../app/components/calendar/ScheduleSkeleton";
import {
    HabitReviewSkeleton,
    ReviewCardsSkeleton,
    WeekRoomSkeleton,
} from "../../../app/components/weekly-review/WeeklyReviewSkeleton";
import { BoardSkeleton, TaskListSkeleton } from "../../../app/components/tasks/TaskListSkeleton";
import {
    AssistantPanelSkeleton,
    DetailPanelSkeleton,
    TaskNoteSkeleton,
} from "../../../app/components/shared/DetailPanelSkeleton";
import type { RoutineDay } from "../../../app/components/habits/RoutineWeekRow";

const DAYS: RoutineDay[] = [
    { iso: "2026-11-22", short: "Sun", initial: "S", dayNum: 22 },
    { iso: "2026-11-23", short: "Mon", initial: "M", dayNum: 23 },
    { iso: "2026-11-24", short: "Tue", initial: "T", dayNum: 24 },
    { iso: "2026-11-25", short: "Wed", initial: "W", dayNum: 25 },
    { iso: "2026-11-26", short: "Thu", initial: "T", dayNum: 26 },
    { iso: "2026-11-27", short: "Fri", initial: "F", dayNum: 27 },
    { iso: "2026-11-28", short: "Sat", initial: "S", dayNum: 28 },
];
const WEEK = { days: DAYS, today: "2026-11-26" };

const SKELETONS: [string, string, () => ReactElement][] = [
    [
        "routines week",
        "Loading routines",
        () => <RoutinesWeekSkeleton {...WEEK} stacked={false} showWeekCount showTodayBand={false} />,
    ],
    [
        "routines week on a phone",
        "Loading routines",
        () => <RoutinesWeekSkeleton {...WEEK} stacked showWeekCount={false} showTodayBand />,
    ],
    ["routines month", "Loading routines", () => <RoutinesMonthSkeleton showTodayBand />],
    ["events cards", "Loading events", () => <EventsSkeleton view="cards" stacked={false} />],
    ["events list", "Loading events", () => <EventsSkeleton view="list" stacked={false} />],
    ["events list on a phone", "Loading events", () => <EventsSkeleton view="list" stacked />],
    ["schedule month", "Loading schedule", () => <ScheduleMonthSkeleton year={2026} month={10} phone={false} />],
    ["schedule month on a phone", "Loading schedule", () => <ScheduleMonthSkeleton year={2026} month={10} phone />],
    ["schedule week", "Loading week schedule", () => <ScheduleWeekSkeleton weekDates={WEEK.days.map((d) => d.iso)} />],
    ["schedule day", "Loading day schedule", () => <ScheduleDaySkeleton phone={false} />],
    ["schedule day on a phone", "Loading day schedule", () => <ScheduleDaySkeleton phone />],
    ["schedule year", "Loading year schedule", () => <ScheduleYearSkeleton />],
    ["review cards", "Loading thoughts", () => <ReviewCardsSkeleton label="Loading thoughts" />],
    ["review routines", "Loading routines", () => <HabitReviewSkeleton />],
    ["review week", "Loading week overview", () => <WeekRoomSkeleton />],
    ["task list", "Loading tasks", () => <TaskListSkeleton />],
    ["board", "Loading board", () => <BoardSkeleton columns={3} />],
    ["task details", "Loading task details", () => <DetailPanelSkeleton kind="task" />],
    ["routine details", "Loading habit details", () => <DetailPanelSkeleton kind="habit" />],
    ["note", "Loading notes", () => <TaskNoteSkeleton />],
    ["assistant", "Loading assistant", () => <AssistantPanelSkeleton width={360} />],
];

it.each(SKELETONS)("%s skeleton is announced and not blank", (_name, label, skeleton) => {
    render(skeleton());
    expect(screen.getByRole("status", { name: label }).childElementCount).toBeGreaterThan(0);
});
