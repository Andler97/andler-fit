# Healthy tips (pillar 7)

Board: pillar 7 "Healthy tips push — Scheduled tips, for example sauna, hydration, sleep and recovery" (P3), and the
Andler Checklist card "Tips push with random advice" fed by "-Advice database". Built 2026-12-19.

## What the user sees
- **Profile → Daily tips**: a switch (off until the user turns it on), "Every day at 10:00" (tap for the time
  sheet), the tip for today, and "General wellness tips, not medical advice." Changes apply at once; there's no Save.
- Switching on asks for notification permission (only then; nothing else in the tips code asks). A "no" still saves
  the choice, and the card says how to allow notifications later; tips then start the next time the app is opened.
- One notification a day at the chosen time: the category's emoji and the tip's title ("🌙 Caffeine curfew"), the
  tip as the text. No sound on iOS; Android puts them on a "Daily tips" channel the user can tune.
- The Today coach's last line points to Daily tips while they're off.

## Content
- `tips.json` holds the list: 41 tips, 11 hydration, 11 sleep, 10 recovery, 9 sauna. **DRAFT written by Claude,
  not vetted by anyone.** The claims are kept general (7+ hours of sleep for adults, caffeine 6 hours before bed,
  sauna safety), but each line needs a check before a public launch. The board's Open decisions has no owner for
  this yet (like the exercise library).
- `node docs/tips/build-tips-seed.mjs` checks the list: unique kebab-case slugs, the four categories, title ≤ 26
  and text ≤ 110 characters (one lock-screen line for the title, two or three for the text), curly apostrophes, en
  dashes in ranges, no repeated text, balanced categories (≤ 3 apart, ≥ 5 each).
- `--write 00NN_<name>` writes a seed migration: upsert by slug (an edit updates the row in place), and a tip that
  leaves the list is hidden (`is_public = false`), never deleted. Apply it with the Supabase MCP `apply_migration`.
  A new category needs a migration (the table's check), the `TIP_*` maps in `src/lib/tips-core.ts` and an icon in
  `src/components/tips-card.tsx`.

## Data (migrations 0019–0020)
- `tips`: the advice database. Public read (RLS `is_public`), written only by migrations.
- `profiles.tips_enabled` (default false) and `profiles.tips_time` (default 10:00, the phone's local time). On the
  profile, so the choice follows the user to a new phone, the data export includes it and account deletion removes
  it. `push_tokens` is still unused.

## Which tip on which day (`src/lib/tips-core.ts`, pure)
- A deal, not a dice roll: each cycle shows every tip once, one category after another (never the same category two
  days running), shuffled per user with a seeded generator. A category's last three tips in one cycle aren't among
  its first two in the next, so a tip doesn't come back within a week (measured: 9 days at the closest over 200 users
  × 2 years; 41 days typical).
- The deal runs from 1 Jan 2026, cycle after cycle, so a day's tip is fixed while the list stays the same: the
  notification and the "Today's tip" on Profile agree, and moving the time doesn't reshuffle anything. Adding,
  hiding or rewording a tip reshuffles from then on.
- `node docs/tips/check.mjs` tests the deal, the delivery times (Sofia time, both DST changes) and the queue upkeep.

## Notifications (`src/lib/tips.ts`)
- Local notifications, not server push: they work offline and in Expo Go, where remote push doesn't (the board's
  "Later: push fan-out for healthy tips" via Expo Push needs push credentials, so the Apple Developer account).
- The phone keeps the next 28 days queued, one DATE notification per day named `tip-YYYY-MM-DD` (iOS allows 64 pending
  per app; fasting uses 3, a workout ping 1). `syncTipNotifications` runs at launch, on sign-in and sign-out, every
  time the app comes to the foreground and after a change in Profile, one call at a time. It's cheap when the queue
  is full: it reads the tips (server, or the copy on the phone when offline) only when a day is missing, the settings
  or time zone changed, or nothing was queued yet. A changed list is picked up at the next top-up (at the latest the
  day after). It never asks for permission and never touches the fasting or workout notifications.
- Signing out, switching tips off or deleting the account takes every queued tip back.
- Not verified on any device yet: the logic is tested with mocked modules (17 cases: top-ups, time and zone changes,
  offline cache, permission, a half-done rebuild, overlapping calls, a user switch, sign-out, Android channel, web).

## Open decisions (owner)
1. Who checks the tips (content, claims, tone), and whether some need a source.
2. Frequency: every day is the only option now. Weekdays only, or a few a week?
3. Default time 10:00, off by default. On by default would need the permission prompt somewhere in onboarding.
4. More categories (the board says "for example"): nutrition, fasting, training?
5. Translations: tips are English; BG/RU/UA would add columns (like `meal_plan_foods.name_bg`).
6. Server push later (push_tokens + Expo Push) once there's an Apple Developer account, or stay local.
