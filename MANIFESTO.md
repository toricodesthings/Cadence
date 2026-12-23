# Cadence Manifesto

> **The planner you can actually stick with.** It adapts to you instead of demanding consistency.

These are the golden rules. They are binding, for people and agents alike.

- **When to read it:** before any breaking change, and before any change a user can see (UI, copy, behaviour, notifications, assistant).
- **Precedence:** the manifesto decides *what* and *why*. `AGENTS.md` files decide *how* the code does it. If a request conflicts with a rule here, stop and say which rule.
- **Changes:** rare and deliberate. Edit in place; never append.

**Cadence is a limb, not a tool.** It holds time, intentions and loose ends so the brain doesn't have to. It speaks the user's mental model, never its own:

- Things that feel different in the user's head look and behave differently on screen.
- Things that feel the same look the same, whatever the database says.
- Every screen answers the user's actual question, in the order they'd ask it, and says each thing **once**.

**Success test:** on a bad week, half-asleep and overwhelmed, you open Cadence and think *"thank god this doesn't ask me anything."* Not motivated. Not productive. **Relieved.**

---

## 1. Who it's for

Real brains, not the fantasy user. People who:

- plan intensely *sometimes* and can't plan at all *often*
- half-use systems, abandon structure, reschedule constantly, and forget what things meant
- are allergic to guilt, streaks, paywalls and artificial limits

Cadence absorbs all of this without breaking. It works on high-energy and low-energy days alike, with no mode toggle. Neurodivergent-first is the core design, not an add-on.

---

## 2. The invariant and the seven laws

**Invariant: reduce cognitive load before adding features.**

- A new capability must *lower* the decisions a user makes per week.
- If it adds configuration, decisions, guilt or noise, it doesn't ship.
- Keep the capability; move its weight into good defaults and optional detail.
- Fewer visible controls must never mean fewer ways to act.

| # | Law | Means |
|---|---|---|
| 1 | **Ten-second comprehension** | Anyone gets a feature's purpose in under 10 seconds. Clear labels, one obvious primary action, visible cause and effect, consistent words. |
| 2 | **Progressive discovery** | First layer obvious, second natural, third expert. Label the way deeper. Shortcuts, gestures and slash commands are never the only way in. |
| 3 | **Visible trust** | Anything that changes user work shows its state (saving, saved, offline, syncing, retry, conflict) beside the work, once. "Saved on this device" ≠ "synced". |
| 4 | **Intact identity** | A feature may deepen an object, never silently replace it. Tasks stay tasks, routines stay routines, captures stay captures. No shadow models. |
| 5 | **At home on every device** | Phone feels native: safe areas, thumb reach, real sheet physics, recomposed layouts. Keyboard, pointer and assistive tech get equal care. Drafts and place survive any resize. |
| 6 | **Calm before power** | Priority: **clarity → calm → confidence → speed → power**. Never reversed. It must work on a crowded schedule, a slow connection and an interrupted day. |
| 7 | **The mind's shape, not the schema's** | Group, name and place by feel, not storage. One thing, one name, one place per screen. Never make the user pick a storage model ("habit or task?"). |

---

## 3. The product model

**Objects:** Task, Event, List (code: `project`), Section, Tag, Routine (code: `habit`), Capture (code: inbox item). Everything else is derived.

**A task is a container, not a checkbox.**

- Only a title is required. A task with 80% empty fields is valid.
- Notes, subtasks, tags, list, due date, scheduled time, repeat, reminders, priority and estimate are all optional.

**Due ≠ Scheduled.** *Due* is when it matters. *Scheduled* is when you plan to do it. Either can exist alone.

**Repeating things come in three kinds.** One question tells them apart: *"if I miss it, what happens?"*

| Kind | If missed | Example | Behaves like |
|---|---|---|---|
| **Fixed** | It passed. Nothing is owed. | Class, shift, therapy | Committed time. No check-off, never overdue. |
| **Routine** | It lets go. The next one comes. | Gym, hydrate, stretch | Something you tend. Check-off, never catch-up. |
| **Task** | It's still owed. It carries over. | Pay rent, clear inbox | A task that returns, and carries over. |

- Only tasks can be overdue. A missed class or gym day is never "needs attention".
- **Streaks are a mirror, not a whip.** Quiet, hideable in Settings. A break is never announced or mourned; the count just restarts.

**Three mental surfaces:**

| Surface | Job | In the app |
|---|---|---|
| **Capture** | Get it out of your head. One input, zero forced decisions. | Capture, Quick Add, natural language |
| **Plan** | Put intentions into time. | Schedule, Upcoming, Lists, Weekly Reset |
| **Do** | Only what matters now, no future anxiety. | Today |

No dashboards, analytics or "insights" screens.

---

## 4. Behaviour

- **Reversible by default.** Undo wherever possible. Snooze, don't delete. Archive, don't erase. If something truly can't be undone, explain the consequence and confirm first. Choosing the assistant's Full mode is that confirmation, for every delete it makes.
- **Failure is neutral.** Overdue isn't an error; missed isn't red. Rescheduling is one gesture. No shame mechanics. When software fails, keep the work and offer a clear next step.
- **Direct manipulation first.** Drag to schedule, defer and reorder, always with a button/menu and keyboard alternative. Typing is the fast path, never a requirement.
- **Interruptions cost something.** Notifications are rare, meaningful and deferrable in one tap. Prefer resurfacing in-app at natural planning moments.
- **Partial structure is fine.** No forced onboarding, required setup or best-practice nagging. Guidance is skippable; defaults are easy to change.

---

## 5. Look and feel: *Twilight Sanctuary*

Opening Cadence feels like **entering a warm, quiet room overlooking a peaceful night landscape**: Apple-like clarity with lantern light, mist and soft glass. Cozy but precise; serious enough for real work.

- **Anti-SaaS.** No boxed admin panels, sterile tables, hard edges, generic shadows or corporate blue. Layered twilight, frosted glass, soft moonlit borders, generous rounding.
- **The atmosphere survives scale.** Every new surface is another room in the same sanctuary. Shared spacing, shapes and materials show what belongs together.
- **Soft is not vague.** Legible over every background, at enlarged text, with visible focus. Colour, motion and sound never carry meaning alone. Accessibility beats an effect: fix the shared surface, don't strip the atmosphere.
- **Motion orients; it doesn't reward.** Only on state changes. Interruptible, calm, reduced on request. No confetti, rewards or celebration.
- **It's the user's room.** Palettes, daylight mode, seasonal presets, density and motion are personal. Every surface must look right in every combination.
- **Third-party UI is unfinished until re-skinned.** Keep its interaction and accessibility; adapt its look.

**Delight is relief:** a thought safely captured, a mistake easily undone, a return after a hard week that asks for no apology.

Tokens, utilities and component rules: `apps/frontend/AGENTS.md` (Design). `app/app.css` is the source of truth.

---

## 6. AI

> **AI handles complexity. You handle intent.** If AI touches intent, trust is gone.

The assistant is an **invisible secretary**, not a chatbot personality.

**Always:**
- Preview before acting by default: draft → user approves → store. Only the user can relax it: Auto applies small changes, Full applies everything (permanent deletes included), and a connected assistant writes at once within the access they granted. A capture or a remembered fact saves at once.
- Allow undo.
- Stay grounded in the user's real data.
- Stay calm and neutral. Be gentler only when the user is visibly overloaded or asks for support.

**Never:** create obligations, silently change schedules, assign urgency or deadlines, auto-prioritise, give unsolicited advice, use motivational language, or say "you usually…" without evidence.

**Approved roles:**
- **Translator:** messy input → structured tasks.
- **Organizer:** suggests groupings, as suggestions only.
- **Simulator:** "fit this into next week?", "what breaks if I skip this?". Simulation is not execution.
- **Load-balancer / mirror:** notices overload or loops ("pushed 3 times") and offers one-tap relief.

**Rollout order (low risk → high impact):** capture intelligence → drafted plans needing approval → quieter adaptive reminders → opt-in background autonomy, *only* once correction burden is proven low. The user can stop it at every step. No black boxes.

**Memory** is visible and deletable. Core facts are kept; ephemeral ones are pruned.

---

## 7. Privacy and trust

- Open source is accountability, not marketing. The stack is self-hostable.
- Telemetry is anonymous: no account id, no content. Usage diagnostics and crash reports are on by default and off in one tap.
- The assistant remembers what you tell it by default; turning that off is one tap. Full memory (learning from activity) is always opt-in. What it learns is visible, correctable and forgettable, and never used to profile you for others.
- Ask for a permission when its feature is used. Say what it enables and what data it uses. If declined, unrelated work keeps working.
- Auth is delegated to Mistwood, the family's shared account; passwords are never stored. **Row-level security on every user query.**
- AI providers are used with training opt-out. User data never trains models.

---

## 8. Never build

Gamification · punishing a broken streak · productivity scores · forced daily planning · locked "pro" features · artificial limits · dashboards of your own failures.

**These are betrayals. Cadence is always free.**

An abuse ceiling is not an artificial limit. A few caps (stored data, assistant spend, sign-in attempts) keep Cadence free for everyone:

- Set far above anything a person would reach.
- Never a tier, never a nudge.
- If one is ever met, it says so plainly and blames nobody.

---

*You are not designing a planner. You are designing a self-regulation surface that happens to use time.*
