# apps/frontend/app/components/habits — routine views

- **Query & cache:** one range query (`useHabitsRange` → `/habits/weekly`, under `weeklyAll`, keyed by start/end/timezone/archive state) feeds week, month, and History so optimistic resolves cover all three; week start comes from settings.
- **Today band:** `RoutineTodayBand` (ring + `RoutineAgendaList` from `shared/RoutineAgendaRow`, current period only) leads month and compact views; on desktop week the grid's today column is the check-in instead, never both.
- **Order:** `sortRoutines` uses this device's choice (Date added default, Time of day, Name, Custom), never today's progress, so a check-in never moves a row. Dragging a grip (`habits/SortableRoutines`) switches to Custom and saves `sortOrder`.
- **Streaks:** quiet and hideable; a break is never announced or mourned, the count just restarts.
- **Views & cells:** Week is `RoutineWeekRow` (done count only, never "of N"); month is `RoutineMonthGrid` (footer shows check-ins and longest run when streaks show; never misses). `RoutineDayCell` allows logging any past scheduled day: click/tap toggles done (touch adds Undo), right-click/long-press opens Done, Skip, Clear.
  - Grids use one roving tab stop (`hooks/ui/use-roving-grid.ts`: arrows, Space, `S` skip, `E` edit).
- **Colours & actions:** `colorAccent` uses the list palette via `routineTone` (default moonlit); personal events use `eventToneStyle` (`--event-ink` stays AA). Pauses run from today (`isRoutinePaused`), never hiding logged days. Menus and editor share `useRoutineActions`.
- **Steps & set times:** `habits/RoutineSteps`: cell tap sets every step, day menu lists them, partial days show "2/3" (`stepProgress`). Set times (`habit.times`, 2+ daily times; never combined with steps) use `habits/RoutineTimes`: cell tap or mouse hover opens `RoutineTimeChecklist`.
  - Steps and times share `RoutineCheckList`; Schedule shows one block per open time (`habit-{id}--{day}--{time}`); whole-day COMPLETED resolves the next open time (`withNextTime`).
- **Shared routines:**
  - `RoutineShareMeta` shows the quiet line under a row (together: avatars + "Sam did it" for COMPLETED only; turns: "Your turn" / "Sam's turn" / "Covered by Sam"; cheers: `HandHeart` + "Sam is cheering you on").
  - `CheeringOnSection` lists supporter routines (`access === "view"`) after the user's own with a 7-day done-only strip and Cheer → Cheered button.
  - Clicking a supporter row opens `CheeringPanel` (no streak, totals, or misses); `edit` participants open `HabitEditor` with Organize, Kind, and Archive hidden and "Remove from my routines" replacing Delete.
  - Supporter routines never reach Today, due counts, or virtual tasks. `ShareRoutineSheet` offers Do it together, Take turns, and Cheer me on.
