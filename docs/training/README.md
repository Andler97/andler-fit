# Training (pillar 4, P2)

Board: "Dynamic full-body training. Curated exercise library is the source of truth; AI assembles and progresses
programs." Andler Checklist: "Training program builder (weekly) → dynamic personalized training (tracks history, varies
exercises over time) via pre-composed sets *or* AI assisted". Goal → focus comes from the board's scenario map.

What's built is the **pre-composed** path: rules in code assemble and progress the program from the curated library.
The AI path, exercise illustrations (Azi Checklist) and a coach-vetted library are not built.

## The library (DRAFT, not vetted)

`exercises.json` holds 65 exercises written by Claude from standard movements. Nobody has reviewed them yet (board,
Open decisions: "who vets the exercise library"). The app says so under the plan.

Each exercise: `slug` (stable key), `name`, `category`, `pattern` (squat, hinge, lunge, push_h, push_v, pull_h, pull_v,
core, isometric, conditioning), `mode` (reps or seconds; holds and intervals are timed), `unilateral` (reps and holds
per side), `primary`/`secondary` muscles, `gear` (what it needs; a chair is assumed everywhere), `difficulty`,
`rank` (easier to harder within a pattern), optional `reps` (its own rep range, for hard bodyweight moves) and `cues`
(2–3 short how-to lines, stored as `instructions`, one per line).

To change it: edit `exercises.json`, run `node docs/training/build-exercise-seed.mjs` (checks it), then
`--write 00NN_<name>` for a new migration and apply it. Rows are matched by slug, so logged sets keep pointing at them.
Never delete a row (sets reference it): set `is_public = false` in a migration. Never rewrite an applied migration.

## The plan (`src/lib/training-core.ts`, pure, Node-testable)

- **Settings** (`training_plans`): workouts a week (2–5), gear, level. The focus follows the active goal: lose weight
  → strength 12–15 reps, rest 45 s, 2 HIIT blocks and a hold; gain muscle → 8–12 reps, 3–4 sets, rests 75–90 s, a
  hold or dynamic core; recomp → 8–12 reps, 1 HIIT block and a hold. An exercise with its own `reps` keeps them.
- **Workouts**: full-body templates (a squat or lunge, a hinge, a push, a pull) cycling A, B, C…; a pattern with no
  exercise for the user's gear falls back to a related one (no shoulders press → chest; no lats → upper back).
- **Choosing exercises**: only what the gear allows and at or below the level. Loaded exercises suit every level at
  or above theirs (the weight scales) and come first when building muscle; holds and intervals also suit every level
  (time and work/rest scale). A slot rotates through up to three about-as-good candidates.
- **Variation over time**: every 4 weeks from the plan's start (a "block") each slot moves to its next candidate.
- **Next workout**: the one after the last finished, so a missed day moves the plan along.

## Progression (`suggest` in training-core)

From the last workout with the same exercise (`last_sets` RPC): weighted → double progression (reps up to the top of
the range on every set, then +2 kg dumbbells / +2.5 kg plates); bodyweight → +1 rep, and at the top a harder variation
("ready for Decline push-up") the user can swap in; holds and intervals → +5 s once every set lasted the full time,
capped at 30 s over the base. First time with a weight: "pick a weight that leaves 2–3 reps in the tank".

## Personal bests and history (board: training that "tracks history")

- **The record** an exercise keeps (`recordKind` in training-core): its heaviest set (more weight, or as much for more
  reps) when it's done with weights; the most reps in a set without weight; the longest hold. Intervals keep none: the
  plan sets their work time, so longer isn't better. Per side for one-sided moves.
- **Where it comes from**: `exercise_bests(p_exercise_ids)` (0018) over every logged set, with the day each best was
  first reached, the number of workouts and the first one's day. Nothing is stored: deleting a workout from history
  changes the bests with it.
- **In the logger**: the record before today rides with the open workout (`best` on each item). A ticked set that beats
  it, or beats an earlier set today that did, gets a trophy in place of its number, a success buzz, and the card a "New
  best" tag (`recordSets` in workout-core). Nothing to beat the first time. The card shows "Best, 13 Dec: 16 kg × 12"
  unless last time's sets already show it. The summary tags the exercise "New best" with what it was ("18 kg × 12, up
  from 16 kg × 12"), and the mascot says so.
- **History sheet** (History on each card): the record and its day, workouts since the first, a chart of each
  workout's top value (heaviest weight, most reps or longest hold; drag to read one), and the latest 20 workouts with
  their sets, the one that set the record tagged Best. Today's sets join it once the workout is finished.

## The workout logger (`src/app/workout.tsx`, logic in `src/lib/workout-core.ts`)

- The workout in progress is a draft in AsyncStorage (`andlerfit:workout:<uid>`), saved 300 ms after each change, on
  background and on close. Closing the screen keeps it; the Training tab shows it "In progress" with Resume. The
  screen stays awake (`expo-keep-awake`).
- Each exercise: rep range and rest, last time's sets and today's target, How to (cues), a row per set (kg for
  weighted exercises, reps or seconds, a Last column) and a tick. Ticking fills empty fields from the target (a
  weight from the set before; a weighted set needs one) and starts the rest timer (−15/+15/Skip). A new weight carries
  on to the unticked sets that had the same one.
- Holds and intervals run a timer: 5 s "get ready", then the work (one-sided holds: side 1, 5 s switch, side 2).
  When it ends the set is logged and the rest starts; the next hold or round of the same exercise starts on its own
  when the rest ends, but only if the app saw it end (after time in the background nothing is logged unseen).
  Stopping early logs what was held; under 3 s is a false start. Haptic taps at 3-2-1, a buzz when work starts, sides
  switch, or a hold, round or rest ends (no sound yet).
- Away from the logger (phone locked, another app, or the logger closed mid-rest), a local notification stands in for
  the buzz: "Time!" when the running hold or round ends, or "Rest's over · Next up: <exercise>, set N" when the rest
  does (`workoutAlert`, scheduled by `scheduleWorkoutAlert` in `src/lib/notifications.ts`, Android channel `workout`).
  It's taken back when the logger is on screen again and when the workout is finished, discarded or replaced, or the
  user signs out. It uses notification permission only if it's already allowed (Fasting reminders ask for it); the
  logger never asks.
- Swap (for today only, before any set is ticked): any exercise of the same pattern the gear allows, any level.
- Finish saves only the ticked sets through `log_workout` (one transaction; the session id is made when the workout
  starts, so a retried save can't log it twice). A workout left open more than 30 minutes after its last set ends a
  minute after that set. Then a summary: time, sets, exercises up on last time.

## Data (migrations 0014–0018)

`exercises` gained slug, pattern, mode, secondary_muscles, gear, unilateral, rank (0014) and reps_low/reps_high (0017);
`training_plans` (one row per user), `workout_sessions`, `workout_sets` (own-row RLS; a set must belong to the user's
own session; `exercise_id` must exist in the library). RPCs (security invoker): `log_workout(p_session, p_sets)`,
`last_sets(p_exercise_ids)`, `exercise_bests(p_exercise_ids)` (0018). An exercise's history is a plain query:
sessions with an inner-joined `workout_sets` filtered to the exercise. All three tables cascade on account deletion and
are in the data export.

## Checks

`node docs/training/check.mjs` (run it after changing the rules or the library): every focus × level × 2–5 days ×
128 gear sets × 3 blocks gives full-body workouts with a pull, nothing above the level or outside the gear, no
exercise twice, 25–50 minutes, own rep ranges kept and timed moves varied; plus progression and logger cases (ticks,
weight carry-over, timers, time away, rests, the background ping's time and text, records and new bests, saved sets,
finish time). `exercise_bests` was checked against sample rows in SQL before it was applied. The screens
were checked on web with a mocked backend; nothing on a phone yet (the background ping only exists on a phone: its
scheduling was tested with mocked modules).

## Open for the owner

- Who vets the library (board, Open decisions), and the exercise illustrations (Azi Checklist).
- AI assembly (board: "AI assembles and progresses programs"): not built; the rules plan above is the fallback it
  would build on.
- A sound when a rest or hold ends with the logger on screen (`expo-audio`, in Expo Go): not built; the phone buzzes.
- An exercise's history opens from the logger only; the Training tab's history sheet lists sets without a way into
  it (a second sheet over a sheet needs checking on the iPhone first).
- Whether the logger should ask for notification permission (say, once at the first workout) so the background ping
  works for people who never turned on Fasting reminders. It doesn't ask today: iOS shows its prompt only once.
