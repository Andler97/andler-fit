# CLAUDE.md — andler-fit

Guidance for Claude (and Claude Code) working in this repo. Read before making changes.

## What this is
andler-fit (andler-fit.com) is a fitness app (think Lifesum): calorie tracking, nutrition, intermittent
fasting, and — later — training, a dietary quiz, healthy-tips push, and a health chatbot.
Mobile-first: **React Native + Expo** (not web-first; web is only used for quick auth/UI checks).

## Product vision — source of truth is the Miro board
Board: https://miro.com/app/board/uXjVENT3fPY=/ (frames: Product, MVP: Phase 1, Roadmap, Architecture,
Data model, Open decisions, Andler Checklist, Azi Checklist).
**Don't invent features, phases, or design direction.** If something isn't on the board or asked for by
the owner, ask first. Re-read the board when planning; the snapshot below is from 2026-11-18.

**The 7 pillars**
| # | Pillar | Phase | Board description |
|---|---|---|---|
| 1 | Goal onboarding | MVP | Pick goal, capture body metrics, compute calorie + macro targets |
| 2 | Calorie tracker + barcode scanner | MVP | Scan packaged goods, Open Food Facts lookup, diary by meal with macros per entry |
| 3 | Intermittent fasting | MVP | Toggle + protocol; local notifications for eating-window start/end |
| 4 | Dynamic full-body training | P2 | Curated exercise library is the source of truth; AI assembles and progresses programs |
| 5 | Dietary quiz | P3 | Finds nutrition gaps, suggests supplements and foods to add through the week |
| 6 | Health chatbot | P4 | Scoped Q&A, health topics only. Concept until the rest is in place |
| 7 | Healthy tips push | P3 | Scheduled tips, e.g. sauna, hydration, sleep, recovery |

**MVP (Phase 1) as specified on the board**
- Onboarding: goal lose weight / gain muscle / recomp; sex, age, height, weight, activity; daily kcal + P/C/F targets.
- Targets: Mifflin-St Jeor BMR × activity = TDEE; goal → deficit / surplus / near-maintenance; protein 1.6–2.2 g/kg, **user can override**.
- Tracker: camera scan → OFF lookup; **cache hits in `foods` via a service-role edge function** (`off-lookup`); diary by meal, macros snapshotted per entry; daily totals vs target; **weight log and trend**.
- Fasting: protocols 16:8, 18:6, 20:4, OMAD, **custom**; local scheduled notifications; works offline, no server push.

**Goal → focus** (board scenario map): weight loss → calorie deficit + cardio/HIIT and isometric holds;
muscle gain → calorie surplus + hypertrophy; fat cut → slight deficit + mix of hypertrophy, cardio/HIIT, isometrics.
**Decided (owner, 2026-11-18):** the third goal is `recomp` at **maintenance** calories, as the code does. The
board's "fat cut / slight deficit" wording doesn't change the math.

**Andler Checklist (feature cards on the board)**: Sign-in (Apple ID / Google) + Resend emails on registration ·
Goal + Edit Goal ("current and desired weight project the most fitting program") · Calorie tracker → barcode
scanner *or* Search food, fed by the product database API · Product library by meal (Breakfast/Lunch/Dinner/Snack)
→ Search food · Intermittent fasting windows tracker · Training program builder (weekly) → dynamic personalized
training (tracks history, varies exercises over time) via pre-composed sets *or* AI assisted, exercise
illustrations (2–3 frame animations, muscle-group highlight) · Dietary quiz → AI-integrated consultant (uses quiz
answers + logged products to suggest foods/supplements for the coming week) · Tips push with random advice ·
Chatbot · AI voice assistant ("Jarvis") · Android build · iOS build.
**Seen on the board 2026-12-18** (newer cards and stickies): "Four languages: EN, BG, RU, UA" · "7-day meal plan
section" · Integrate Apple Health / Android Health Connect step counting (a first cut from the iPhone's own motion
sensor is built: Steps below) · a calisthenics course ($5/month) · store
go-to / disliked foods · Goal → Weight loss / Maintenance / Muscle gain → Lean bulk / Dirty bulk · stickies "✅ The
end of the eating window… - Fasting shown in a 'speedometer' fashion - Ladies' fasting" (the speedometer is built;
"Ladies' fasting" isn't specified anywhere, so it isn't built: ask the owner) and "✅ Omnivore / ✅ Vegetarian meal
plan - Lactose-free - Allergen-free".

**Design** is owned on the Azi Checklist and **not decided yet**: colors (red and grey?), fonts, misc. elements;
an interactive buffed chibi biker mascot; interface arrangement (element positions, amount and size of text);
exercise illustrations/animations. **Owner, 2026-11-20:** where a color has to be picked, use **red and gray**
(not Lifesum's green). **Owner, 2026-11-21: dark theme.** Bottom sheets use `card`, one step above the page.
**Red fills under white text or icons use `primaryDark`** (buttons, + buttons, active pills, the calendar's
selected day, Delete; owner, 2026-11-21): white on `primary` is 3.4:1, under WCAG AA, and 5.0:1 on `primaryDark`.
`primary` is for red/pink text and icons; `accent` for rings, bars, gauges and particles. The app icon and splash
(blue `#208AEF`) are still Expo template placeholders. Lifesum screenshots are the owner's reference for
food-logging layout; the board's "Nutritional information" panel was explicitly left out for now.

**Owner, 2026-12-18 (design notes not on the board):**
- **Two themes by the profile's sex.** Male: black, dark gray and red (the dark palette above: bg `#000000`, card
  `#1C1C1E`, border `#2C2C2E`, text `#FAFAFA`, muted `#8E8E93`, primary/accent `#FF453A`, primaryDark `#D7263D`).
  Female: pink and white, a light theme (bg `#FFF4F8`, card `#FFFFFF`, border `#F6D9E6`, text `#2A1520`, muted
  `#8A6676`, primary `#D6006F` for text, primaryDark `#C2005F` for fills, accent `#FF1B8D` = Andler Riders' neon pink
  for graphics, danger `#DC0F49`). **Decided (owner, 2026-12-18): sex is Male or Female only, no "Other".** Until
  it's known (sign-in, the start of onboarding) the app uses the male theme. The goal form's Male/Female pills
  preview the theme live.
- **Trackers animate when they move**, differently per theme: yellow metal-scraping sparks (male), bubbles (female).
  Progress bars, rings and the fasting dial glide to new values (0.9 s) and throw particles off their moving tip.
- **Two mascots that guide and encourage**: a buffed chibi biker in all black, always in a black helmet and black
  visor (male); an elegant chibi bikeress in all white, white helmet, black visor, blonde hair coming out from below
  the helmet (female). The current drawings are code-drawn placeholders until the Azi Checklist's mascot is designed.
- The board's "Fasting shown in a 'speedometer' fashion" sticky is built as the fasting dial.
- **Brand: Andler** (andler-riders.com, source in the `Andler97/motorcycle-joyride` repo): premium motorcycle
  joyrides in Burgas / Sunny Beach (pro rider drives, you ride on the back), aiming at a premium moto network
  (moto taxi, rescue, chauffeur) for congested cities. Look: black, a white brush "ANDLER" wordmark, neon pink
  `#FF1B8D`, crimson `#DC0F49`, sunset orange `#FF6535`, glowing ember motes. Voice: short, punchy, upbeat ("Short
  rides. Big thrills.", "The city is stuck. We are not."). The mascots' lines follow that voice.

Build UI on the theme: `useTheme()` and `makeStyles()` from `src/providers/theme.tsx`, tokens in `src/lib/theme.ts`
(both palettes have the same keys). Never import a palette directly in a screen, and don't introduce a visual
direction of your own beyond the owner's notes.

**Decided (owner, 2026-11-18):** sign-in is **Google + Apple only**, with no email/password or magic link,
even though the board's Architecture frame says "Auth (email)" and Open decisions still lists it.

**Open decisions (board, not blocking)**: default units metric (BG) vs imperial
toggle; languages EN now, then BG/RU/UA via i18n (the board's "Four languages: EN, BG, RU, UA" card); monetization (Stripe subscription, when); GDPR consent + data
export/delete (health data); paid food-DB fallback if OFF coverage gaps show; who vets the exercise library.
Board recommendations (stickies): metric default and i18n keys from day 1 so BG/RU drop in later; treat GDPR
export + delete as a P1 chore before any public launch.

## Implementation status (2026-12-20)
| Area | State |
|---|---|
| Google sign-in | ✅ iPhone (Expo Go, S256 PKCE), ✅ web. Android dev build exists, never run on a device |
| Apple sign-in | ⏸ wired, deferred (needs the ~$100/yr Apple Developer account; also unlocks App Store + iOS builds) |
| Resend registration emails | ❌ not started |
| Onboarding → targets | ✅ math matches DB; ran on web, not re-run on iPhone. ✅ web (2026-12-19, backend mocked): the goal form shows the targets live (kcal, how they're built, P/C/F) and a **protein per kg** stepper (the board's "user can override"); Save wrote the overridden `protein_g`, and Edit goal reads the override back |
| Edit goal | ✅ iPhone (Expo Go): `/edit-goal` modal prefills from profile + active goal + latest weigh-in; saves keep goal history and `onboarded_at`. Weigh-in-on-weight-change not yet exercised |
| Food search + scan | ✅ web, signed in (2026-11-21): live search while typing, Search → USDA with a generic food first ("Egg": Small…Jumbo, Medium default), Packaged foods → OFF, favorites + recents in FOOD, portion picker, Grams starting at 0, Track → `food_log_entries` with `food_id`/`servings`/`serving_label` (rows checked). `food-search { barcode }` returns OFF products with a `foodId`. ❌ not yet run on iPhone (camera scan → detail untested) |
| Diary by meal | ✅ web (2026-11-21), not yet on iPhone: Breakfast/Lunch/Dinner/Snack cards with kcal eaten vs a recommended band (`MEAL_SHARES` by goal category: 25/30/30/15 % of the daily target for weight loss and maintenance, 25/25/25/25 for the bulks until the owner confirms; ±15 %), entries per meal; tapping anywhere on a card (or its +) opens add-food for that meal (owner); swipe an entry left for Edit and a red Delete (long-press still deletes). ✅ web (2026-12-19, backend mocked): Edit opens `/entry/[id]`, the food detail form prefilled with the entry's portion, amount and meal; Save is off until something changes, writes only `meal_type` when only the meal moved (macros kept) and re-snapshots the macros when the amount changed; Delete entry confirms first. Entries whose food row is gone are edited from their own snapshot (macros per 100 g, their portion) |
| Diary days | ✅ web (2026-11-21), not yet on iPhone: ‹ TODAY, 21 NOV › header (Yesterday/Tomorrow/weekday), tap the date → today, long-press → month calendar; range sign-up day (max 365 d back) … today + 7, arrows disable at the bounds. The viewed day rides as a `date` param through add-food → scan / food detail → `trackFood(…, loggedOn)` (row checked: logging on "tomorrow" wrote `logged_on` = tomorrow) |
| Weight log + trend | ✅ web (2026-12-18, backend mocked in the browser), not on iPhone: `/weight` modal (Today's Weight card, Profile → Weight log): latest weigh-in, change over the range, weekly pace vs plan, kg to target with ≈ weeks, progress from the goal's start weight, chart (1M/3M/6M/1Y/All; trend line, weigh-in dots, dashed target; drag to read a day), a nudge to update targets once the trend is 2 kg from the goal's start weight, the weigh-ins list (tap to edit or delete). Log sheet: day stepper (up to 365 days back), ±0.1 kg, one weigh-in per day. Today's card follows the viewed day (none on future days). Rows checked in the mock only; chart scrubbing untested on a phone |
| Fasting | ✅ web (2026-12-19, backend mocked): 16:8, 18:6, 20:4, OMAD and **Custom** (whole-hour eating window from 1 h to 12 h, i.e. 23:1 to 12:12; the pill shows the ratio; the app's bounds, the DB allows 30 min–23 h). Start time from a picker sheet (24 hours × quarter hours), no typed HH:MM. Save reads "Saved" until something changes (reminders follow Save only). "Your day" timeline (eating window, fasting window, ketosis checkpoint at fast start + 12 h), live from the form. Save → local notifications (start, end, `fasting-ketosis` at +12 h when "fasting starts" is on) not verified on any device; `fasting_logs` unused |
| Meal plans | ✅ web (2026-12-08), not yet on iPhone: tab with the first-visit pop-up, quiz (diet, likes, dislikes, food groups, disclaimer; foods by general name, no protein bars), plan view (day strip, meals with grams, "What we changed"; since 2026-12-19 "Foods you rarely eat": each quiz group answered Rarely with how often the shown week has it, ✅ web with the backend mocked, both themes and a vegetarian plan), rescale on goal change, **Log meal** (one insert of Grams entries on the plan day; rows checked) and the weekly **shopping list** (ticks on the device). Since 2026-12-09 weight loss, maintenance and lean bulk, omnivore and vegetarian, all start from W1 and are fitted to the targets (second snack, next-best swaps, repeated day, since 2026-12-19 the passing day that keeps the most food groups, live since `meal-plan` v4 (2026-12-20); ±7.5 % kcal, fat 18–35 %); since 2026-12-20, live in `meal-plan` v5 (deployed that day, byte-for-byte the repo's files; no live call seen yet), plans also put in foods for the quiz's Rarely groups the week lacks (nuts on an oat bowl or skyr, else a salad; legumes, whole grains and oily fish by swap), each with a line in "What we changed" (✅ web with the backend mocked, both themes, an omnivore and a vegetarian plan); dirty bulk says "Coming soon". Not yet seen in the app: a plan with a second snack or a repeated day, or a maintenance or lean-bulk plan (a vegetarian one only on web with the backend mocked). The AI path has never completed: the Anthropic account's credit balance is too low, so every plan so far is the rules fallback (`meal_plan_runs.outcome = 'fallback'`) |
| Training (P2) | ✅ web (2026-12-19, backend mocked): **Training tab** (setup: 2–5 workouts a week, gear, level; the focus follows the goal), a weekly full-body plan built by rules from the curated library (not AI), this week's count, next up / pick another, history (tap for sets, delete). **Workout logger** (`/workout`): targets from last time, tick sets (a weighted set needs a weight), rest timer, hold/HIIT timers that chain rounds, a notification when the rest or hold ends with the logger off screen (scheduling tested with mocked modules only), swap for today, Finish → `log_workout` (payload checked in the mock), summary. **Personal bests**: a trophy on a set that beats the record (heaviest set, most reps or longest hold), "New best" with what it was in the summary, and an exercise **History** sheet (the record, a chart of each workout's top set, the latest workouts) from each logger card. The open workout lives on the phone until Finish. Migrations 0014–0018 applied. ⚠ The 65-exercise library is a draft Claude wrote, **not vetted**. Not on iPhone (haptics, keep-awake, number pads untested) |
| Healthy tips (P3) | ✅ web (2026-12-19, backend mocked): **Profile → Daily tips** (off until switched on; switching on asks for notification permission), "Every day at 10:00" with the time sheet, today's tip, "not medical advice"; changes apply at once (rows checked in the mock). One local notification a day, 28 days queued and topped up at launch and on every return to the app (`src/lib/tips.ts`); a per-user deal so a day's tip is fixed and never the same category twice in a row (`src/lib/tips-core.ts`, `node docs/tips/check.mjs`). The Today coach's last line points to it while off. Migrations 0019–0020 applied (41 tips). ⚠ The tips are a draft Claude wrote, **not vetted**. Scheduling tested with mocked modules only (17 cases); never run on a device. Details and open decisions: `docs/tips/README.md` |
| Steps (board: step counting) | ✅ web (2026-12-20): the design preview shows every steps card in both themes, and the week sheet's day taps and goal stepper work there; Today and Profile show no steps on web (mocked session, as intended). The hook's logic passes `node docs/steps/hook-check.cjs` (41 checks on mocked modules, incl. refreshes interrupted at every wait) and the day math `node docs/steps/check.mjs`. ⚠ **Never run on an iPhone**: Core Motion, the prompt in Expo Go and live counting are untested. What it is (owner approved 2026-12-20): the iPhone's own count from Core Motion via `expo-sensors`' Pedometer, in Expo Go. Today, under the meals: the viewed day's steps for the 7 days the phone keeps (today's live while Today is open), a mini week and a bar to the goal; tap for the week sheet (bars, the average of the full days, days at goal, the goal stepper). On today only: "Count your steps" (Not now / Show my steps; the iOS prompt comes only from that button or Profile's switch) or, when refused, "Steps are off" with Open Settings. Profile → Steps shows or hides them. The goal (1,000–40,000 in 500s; default 10,000 is **Claude's pick, not the owner's**) and the hide choice are per-user `andlerfit:` keys on the phone; steps are never stored or sent. They add no calories (the activity level already counts movement). The Today coach gets a steps line. ❌ Apple Health (Apple Watch steps, more than 7 days) needs the Apple Developer account; ❌ Android needs Health Connect and a dev build |
| Themes (male / female) | ✅ web (2026-12-18, backend mocked in the browser): sign-in, onboarding (pills switch the theme live), Today, Fasting, design preview; `npx expo export` iOS + Android bundle. Earlier dark-only checks (2026-11-21) covered add-food, food detail + sheets, profile, edit goal. ✅ web (2026-12-20, backend mocked): the female theme on add-food (live, Search, Packaged, quick add), food detail and its portion and meal sheets, entry edit, scan (web shows the camera-permission screen), meal plans (pop-up, empty state, every quiz step, making, the error results, plan, Log meal, shopping list with ticks), the diary swipe, the month calendar, the weigh-in sheet, Profile's delete sheet and an `ErrorNote`; no screen hard-codes a color (none outside `src/lib/theme.ts`). Not seen: anything on iPhone (incl. `Appearance.setColorScheme` turning alerts/keyboard light for women in Expo Go, and the text cursor: no input sets `selectionColor`, so iOS likely draws its default blue in both themes) |
| Tracker motion | ✅ web: progress bars, rings and the fasting dial glide 0 → value on mount and to each new value, with sparks (male) or bubbles (female) off the tip; reduced motion jumps and shows none. Not on iPhone (frame rate untested) |
| Fasting speedometer | ✅ web: 240° dial as long as the fast, hour ticks, the fat-burning zone from 12 h shaded, pointer + progress arc, readout (hours into the fast, or the eating window's time left). Live every 30 s and from unsaved form edits |
| Mascots + coach | ✅ web: biker / bikeress (placeholder art) with idle breathing, a visor glint, poses (idle, wave, cheer, point) and a hop on tap; both on sign-in; a coach bubble on Today (today only), Fasting and the goal form, tap for the next line (`src/lib/coach.ts`). Not on iPhone |
| i18n / units | ❌ English strings hard-coded; metric only (`profiles.locale`/`unit_system` exist, unused) |
| GDPR export/delete | ✅ web (2026-12-19, backend mocked): Profile → Your data. **Download your data** reads every user table (`SOURCES` in `src/lib/account.ts`, 1,000-row pages) into one JSON file: the share sheet on phones (`expo-sharing`), a download on web; checked with 1,500 diary rows. **Delete account** (a sheet that says what goes) calls the `delete-account` edge function (user from the JWT, a confirm phrase; deletes the user's private custom foods, then the auth user, and every user table cascades), then cancels the fasting reminders and daily tips, clears the device's `andlerfit:` keys and signs out locally. `delete-account` is deployed (2026-12-20, v1, JWT required; byte-for-byte the repo's file, passes `deno check`, and every user table's foreign key to `auth.users` cascades). ⚠ It has never been called: cloud sessions can't reach the project's host, so not even its no-user 401 has been seen. Never run against a real account. GDPR consent (privacy policy, health-data consent) is still open |

**Known issues**
- A tap on a diary entry opens add-food for its meal, like the rest of the card (owner, 2026-11-21); editing is
  in the swipe (Edit next to Delete). Entries can't move to another day.
- Load errors show as an `ErrorNote` (kit) with Try again on Fasting, Profile and Weight; Today, add-food and food
  detail show theirs as text (Today's weight card says "Weigh-ins unavailable" without blocking the diary). Fasting shows its form only once the saved settings are in, and loads keyed on the user id
  (a session object changes on every token refresh, which reloaded the settings over unsaved edits).
- Contrast: fat (`#636366`) on a card is 2.8:1, under 3:1 for graphics; the ring/bar track (`border`) is a faint
  1.2:1 on a card. Text, muted text and red text/icons are ≥ 5:1.
- Female theme contrast: the pink `accent` on white is 3.6:1 (graphics only, never text) and carbs (`#B08497`) 3.2:1;
  the bar track (`border`) is a faint 1.3:1 on white, like the dark theme's. The mascots' outlines are 2.3–2.9:1 on
  their backgrounds; they're decorative.
- The black biker on the black theme relies on its gray outline and the red floor glow; it's low-key by design (all
  black was asked for). Check it on the iPhone before tuning `mascotPalettes.biker`.
- The launch screen is black for everyone (app.json), so women see black, then pink once the profile loads.
- Tab icons are Ionicons (filled when selected). On web the tab labels' descenders are clipped (RN-web caps the
  one-line label's height); a `lineHeight` doesn't help there. Native measures labels itself (unchecked on iPhone).
- Use the kit's `Toggle`, not RN's `Switch` (owner, 2026-11-21: white knob, "ON" inside the red track). `Switch`
  can't show a label, and on web it paints its own teal thumb.
- OFF text search (search.openfoodfacts.org) has no serving sizes, and USDA Foundation/SR Legacy foods have no
  portions, so those results offer Grams only. OFF barcode products get "Serving (x g)".
- OFF text results are crowd-sourced. Ones with no energy value are hidden from Packaged search (owner,
  2026-11-21; the function over-fetches to keep ~25 results), but barcode lookups still return them. Implausible
  values (e.g. a 5 kcal "Nutella") still show.
- One USDA Foundation row cached before 0005 ("Eggs, Grade A, Large, egg whole") is kept because a diary entry and
  a favorite use it, so it still shows in live search; the unused egg white / yolk rows were deleted (owner,
  2026-11-21). New searches don't add Foundation foods.
- RN-web ignores `accessibilityState.checked` and the `accessibilityValue` object: radios also set `aria-checked`
  (the kit's `Pill`, the steps week bars) and adjustables `aria-valuemin/max/now/text` (the step goal), or web
  reads no state.
- Steps: Apple Watch steps aren't counted (Core Motion counts the phone; the sheet says so). With Today left open
  across midnight on a phone that doesn't move, steps keep the old day until the next step or return to the app.
- RN-web renders `accessibilityRole="button"` as a real `<button>`: never nest one inside another (the meal
  card is a role-less, `accessible={false}` Pressable around the labelled + button). The kit's `Button` has the role
  too (since 2026-12-19, with its title as the label and disabled/busy state), so never put one inside a pressable
  that has a button role.
- Metro started before `npm install` of a new package can fail web SSR with `Requiring unknown module "N"`;
  restart it with `--clear`.
- Web SSR can run Metro out of heap (4 GB) when several page loads arrive during the first bundle. Start web with
  `NODE_OPTIONS=--max-old-space-size=8192` and load one page until the first bundle is done.
- Diary swipes: once a row is open its content ignores touches, so a swipe's release (and web's trailing click)
  lands on the meal card. Every card/+/entry tap goes through `pressMeal`, which ignores presses within 500 ms of
  swipe activity and, while a Delete is showing, only closes it. Keep new tap targets in the card on that path.
- The Apple button shows on iOS and fails in Expo Go.
- Meal plans still say "Coming soon" to heavy users at the kcal floor (`baselineFits` before the quiz, `unsupported`
  / `targets` from the function): protein is 1.8–2.2 g/kg of current weight, which W1 can't fit into 1,200–1,500 kcal
  (e.g. 150 g at 1,200). About 5 % of weight-loss body types; changing the protein basis is the owner's call
  (`docs/meal-plans/README.md`, open decision 6). Dirty bulk has no baseline yet.
- Maintenance and lean-bulk plans are W1 scaled up (owner, 2026-12-09), so many get a second snack (~25 % of
  maintenance, ~35 % of lean-bulk plans) and some repeat a day; their own baselines (M1, LB1) would fix that.
- Rules-fallback plans keep W1's dish names with the swapped food's main word put in ("Trout chili", "…, salad,
  quinoa"), which can read oddly, and a rules stand-in can be an odd fit (with rye bread and rice cakes disliked,
  the smoked-salmon snack gets oats: "Oats with skyr and smoked salmon"); the AI path renames dishes itself.
- Gap foods (`closeGaps`) need room on a day: 32 of 556 vegetarian weight-loss plans (heavy users near the kcal
  floor) still have nuts in under 3 meals, and "Foods you rarely eat" says so. Salads are found by the dish name
  ("salad"). Measured in `node docs/meal-plans/check-week.mts`.
- Training: no sound when a rest or hold ends on screen (haptics only); HIIT rounds don't chain after time away. Away
  from the logger a notification says the rest or hold is over, but only if notification permission was already
  given (Fasting reminders ask; the logger doesn't). Exercise illustrations (Azi Checklist) aren't built.
- The shopping list sums the plan's grams in the state the plan uses: rice and potatoes cooked, pasta and oats
  dry, meat and fish raw (the screen says so).

## Stack
- Expo SDK 58, React Native 0.88, expo-router (file-based routing under `src/app`), TypeScript (strict), React Compiler on.
- Backend: Supabase (Postgres + RLS, Auth, Edge Functions). Project ref `kwwmliqibpgyolehatmw`, org "Andler Test", region eu-central-1.
- Food data: USDA FoodData Central (generic foods) + Open Food Facts (packaged foods, barcodes), both via the
  `food-search` edge function. UI extras: `react-native-svg` (rings, dial, mascots), `@expo/vector-icons`
  (Ionicons), `react-native-reanimated` (tweens, particles, mascot poses, all on the UI thread), `expo-file-system` +
  `expo-sharing` (the data export's file and share sheet), `expo-keep-awake` (screen on during a workout),
  `expo-haptics` (timer taps), `expo-sensors` (Pedometer: the iPhone's step count); all in Expo Go.
- Effects: no effects library on purpose. Sparks and bubbles are a small Reanimated particle pool
  (`src/components/fx/particles.tsx`) that runs in Expo Go and on web. If effects outgrow it, `@shopify/react-native-skia`
  (in Expo Go; web needs CanvasKit WASM loaded first) or `lottie-react-native` with free LottieFiles animations
  (check each file's license) are the upgrade paths.
- Builds: EAS project `@andler97/andlerfit` (`eas.json` profiles: development / preview / production).
- Repo: github.com/Andler97/andler-fit (`main`). Path alias: `@/*` -> `src/*`.

## Run it
The target is a **dev build** (`expo-dev-client`). The owner's only device is an **iPhone** and there's no
Apple Developer account yet, so device testing is **Expo Go on iPhone** (camera, local notifications and
Google sign-in work; Apple sign-in doesn't).
```
npm install
npx expo start --go           # Expo Go on iPhone (scan the QR with the Camera app)
npx expo start --dev-client   # dev build (Android APK from EAS)
npx expo start --web          # quick loop for auth/onboarding/tracker UI only (no camera on web)
npx eas-cli build --profile development --platform android   # cloud dev build (APK)
```
- Windows dev box: no Android SDK / JDK 17 locally → native builds go through EAS. iOS dev builds need the
  Apple Developer account (`npx eas-cli device:create`, then `--platform ios`).
- Phone and PC on the same Wi-Fi. If Windows Firewall blocks Node (network is "Public"), allow it or use
  `--tunnel` (needs `@expo/ngrok`). Port 8081 is often taken on this machine → `--port 8082` is fine for
  native, but web OAuth only allow-lists `http://localhost:8081`.
- `.env` holds `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (gitignored). Anything
  `EXPO_PUBLIC_*` ships in the bundle — never put secrets there.

## Before you finish any change
- `npx tsc --noEmit` must pass (CI-worthy gate). For native-affecting changes also bundle:
  `npx expo export --platform ios --output-dir <tmp>` (and `android`) to catch import/runtime-only errors.
- Lint isn't configured (no ESLint config; `npx expo lint` would scaffold one).
- Keep changes minimal and typed. No secrets in git (`.env` stays ignored).
- UI work: verify on the iPhone (Expo Go), not just web; RN-web renders differently.

## Adding a feature
1. **Schema**: new `supabase/migrations/000N_<name>.sql`; own-row RLS on every user table
   (`auth.uid() = user_id`); apply via the Supabase MCP `apply_migration` (or `supabase db push`);
   run security + performance advisors and keep them at zero.
2. **Types**: update `src/types/db.ts` (hand-written).
3. **Data access**: existing screens call `supabase` inline; for new features prefer `src/lib/<feature>.ts`
   and handle `error`.
4. **Routes**: files under `src/app/`; tabs in `(tabs)/_layout.tsx`; modals registered in the root `Stack`
   (`src/app/_layout.tsx`), which also holds the auth/onboarding redirect gate. The gate sends onboarded users
   out of `(auth)`/`(onboarding)`, so screens for signed-in, onboarded users must live outside those groups
   (that's why editing a goal is `src/app/edit-goal.tsx`, not the onboarding route). Typed routes
   (`.expo/types`) regenerate only while Metro runs, so start it before `tsc` after adding a route.
5. **UI**: compose from `src/components/kit.tsx`; style with `makeStyles((theme) => …)` and read colors with
   `useTheme()` (`src/providers/theme.tsx`), so both themes work; no hard-coded colors. Trackers come from the kit
   (`ProgressBar`, `Ring`) or `speedometer.tsx` so they animate with the theme's particles; a mascot message goes in
   `src/lib/coach.ts` and on screen through `CoachLines`. Check both themes in the dev-only design preview
   (Profile → Design preview; on web `/design-preview` opens signed out in development).
6. **Native modules**: `npx expo install <pkg>` only. A module that isn't in Expo Go needs a dev build,
   which is Android-only until there's an Apple Developer account, so iPhone testing would stop.
7. **Secrets**: server-side only (Supabase Edge Function secrets), never `EXPO_PUBLIC_*`.
8. **Verify** on the iPhone and check the rows in Supabase (MCP `execute_sql`), then commit.

## Auth — hard-won gotchas (don't regress these)
- **Never `await` a Supabase data query inside `onAuthStateChange`.** It holds an auth lock and deadlocks on web. Track the session in the callback; load the profile in a separate effect keyed on the user id. (See `src/providers/auth.tsx`.)
- **`loading` stays true until the signed-in user's profile has loaded** (fixed 2026-12-18). Before, the gate routed
  on a profile that hadn't arrived: every launch went through `/(onboarding)/goal` and back to the tabs, and a deep
  link (a modal route such as `/weight`) was lost. `/` is a placeholder spinner (`src/app/index.tsx`) that the gate
  sends on to the tabs. A failed profile load shows "Can't reach your profile" with Try again and Sign out, where it
  used to look like a new user and open onboarding.
- `flowType: 'pkce'` is required (OAuth returns `?code=`, exchanged via `exchangeCodeForSession`).
- **Keep `import '@/lib/webcrypto'` before `createClient`** (`src/lib/supabase.ts`). Hermes has no WebCrypto; without the expo-crypto shim supabase-js silently uses a Math.random verifier and a `plain` challenge. Check: edge logs for `/auth/v1/authorize` show `code_challenge_method=s256`.
- Web uses a full-page redirect (`redirectTo: window.location.origin`); native uses `WebBrowser.openAuthSessionAsync` + manual code exchange (also caught from `Linking` events, deduped per code). App scheme is `andlerfit`.
- Native redirect is the fixed string `andlerfit://`. **Don't use `makeRedirectUri`/`Linking.createURL` for it** in dev builds: they embed the Metro host (`andlerfit://192.168.x.x:8081`), which isn't allow-listed, so Supabase silently falls back to the Site URL. Only Expo Go uses `Linking.createURL('/')` (`exp://<host>/--/`).
- Supabase falls back to the Site URL *silently* when `redirect_to` isn't allow-listed. To check a redirect, start `/auth/v1/authorize?provider=google&redirect_to=...&code_challenge=<marker>` and read `referrer` from `auth.flow_state` for that challenge. Allow-list edits take ~1–2 min to propagate.
- Apple Sign-In is wired but **deferred** (needs a paid Apple Developer account). Keep it iOS-only and non-blocking.
- Supabase Auth config needed for sign-in to work: Google provider keys + redirect allow-list (`andlerfit://`, `exp://**` for Expo Go — remove once there's a real iOS build, and `http://localhost:8081` for web dev).

## Native gotchas
- Android 13+ shows the notification permission prompt only after a channel exists: create the `fasting` channel before `requestPermissionsAsync` and schedule on it (`src/lib/notifications.ts`).
- `CameraView.onBarcodeScanned` fires many times per second; gate it with a ref, not state (`src/app/scan.tsx`).
- Gesture handler 3 has no legacy `Swipeable`: use `react-native-gesture-handler/ReanimatedSwipeable` (in Expo Go
  with Reanimated 4). The root layout wraps the app in `GestureHandlerRootView`; keep it outermost.
- Fasting reminders are scheduled on **Save**, not on toggle. Remote push doesn't work in Expo Go; it needs a dev build with push credentials (iOS: APNs → Apple Developer account), which is why daily tips are local notifications.
- `syncFastingNotifications` (root layout, at launch and on every sign-in/out) keeps the device's reminders in line
  with the signed-in user's saved settings: it reschedules when the saved settings (kept as a signature under
  `andlerfit:fasting-reminders`) or the queued IDs don't match, cancels on sign-out or when reminders are off, never
  asks for permission and keeps the queue when offline. So reminders survive a reinstall or a new phone and stop for
  whoever signs out. Logic tested with mocked modules (2026-12-19); not yet run on a device.
- Daily tips are one-off DATE notifications (`tip-YYYY-MM-DD`, channel `tips`), 28 days ahead, because each day
  has its own text (a repeating trigger can't change it). `syncTipNotifications` (root layout: launch, sign-in/out,
  every return to the foreground; Profile after a change) tops the queue up, rebuilds it when the time, time zone or
  tip list changed, cancels on sign-out or when tips are off, never asks for permission and never touches the
  fasting or workout IDs. A profile that failed to load leaves the queue alone (unknown isn't "off").
- Steps (`src/lib/steps.ts`): on iOS `Pedometer` is Core Motion. `getStepCountAsync(start, end)` answers for the
  last 7 days only; `watchStepCount` counts from the moment it's called and stops in the background, so `useSteps`
  starts the watch before reading the week and reads again on every focus and return. The Motion & Fitness prompt
  comes only from "Show my steps" on Today or Profile's switch, never at launch. The `expo-sensors` plugin
  (`app.json`) writes `NSMotionUsageDescription` for builds; Expo Go shows its own text. Android's pedometer keeps no
  history, so the app doesn't use it and `app.json` blocks `ACTIVITY_RECOGNITION`, which `expo-sensors` adds.
  `useSteps` lets only the latest refresh change anything (a generation number checked after every await; a blur,
  the background and hiding bump it too): keep that pattern and run `node docs/steps/hook-check.cjs` after changes.
- `confirmAsync(title, message, confirmText, destructive = true)`: pass `false` for something that can be undone
  (Hide steps), so iOS doesn't draw the button red.
- Fast Refresh after editing provider/client modules can log a bogus `useAuth must be used within an AuthProvider` on web; reload before treating it as a bug.

## Database
- Migrations: `supabase/migrations/` (`0001_init_mvp`, `0002_harden_functions`, `0003_food_search`,
  `0004_foods_upsert_key`, `0005_generic_foods_search`, `0006_rice_generics`, `0007_meal_plans`,
  `0008_rls_initplan_fk_indexes`, `0009_seed_w1`, `0010_seed_meal_plan_foods`, `0011_meal_plan_quiz_names`,
  `0012_user_plan_dish_names`, `0013_profiles_sex_male_female`, `0014_training`, `0015_seed_exercises`,
  `0016_seed_exercises_dumbbells`, `0017_exercise_rep_ranges`, `0018_exercise_bests`, `0019_tips`,
  `0020_seed_tips`). Apply in order.
- `profiles.sex` is `'male'`, `'female'` or null before onboarding (0013, validated; owner 2026-12-18: no "Other").
- `profiles.tips_enabled` (default false) and `tips_time` (default 10:00, the phone's local time) hold the daily-tip
  choice (0019). `tips` is the advice database: public read, written only by migrations from `docs/tips/tips.json`
  (`build-tips-seed.mjs --write 00NN_<name>`; a removed tip is hidden, never deleted).
- The Supabase MCP's database calls can time out for a while (2026-12-18: ~30 min, while `get_project` said
  `ACTIVE_HEALTHY`). Wait and retry; don't change anything to work around it.
- Every user table has RLS: a row is visible/writable only to `auth.uid() = user_id` (profiles key on `id`). A trigger creates the `profiles` row on sign-up.
- **A new user table** needs `references auth.users(id) on delete cascade` (account deletion relies on it) and a line in
  `SOURCES` (`src/lib/account.ts`), or the data export leaves it out.
- `foods`: public read of the USDA/OFF cache rows; clients may only write their own `custom` foods. Cache writes go
  through the service-role `food-search` edge function, never the client. Diary entries still snapshot macros, and
  now also carry `food_id`, `servings` and `serving_label`.
- An upsert's `onConflict` columns need a **non-partial** unique index: Postgres can't pick a partial index as the
  arbiter unless the statement repeats its predicate, which PostgREST doesn't (`42P10`). That's why 0004 replaced
  `foods_source_external_uniq`.
- `food_log_entries.logged_on` is the **local** date of the diary day being viewed (not always today):
  `trackFood` takes it, and screens pass it on as a `date` route param ('YYYY-MM-DD', checked with `isISODate`).
  `weight_logs.logged_on` defaults to the UTC date, so always set it from the client (`saveGoal` and `logWeight` do).
- Weigh-ins are one per day in the app: `dailyWeights` keeps a day's latest row, `logWeight` updates it (or inserts)
  and `deleteWeightDay` removes the day. The table has no unique key per day, and `saveGoal` inserts its own row.
- The weight trend (`trendSeries`, `src/lib/weight.ts`) is a local straight-line fit, Gaussian weights 7 days wide,
  not a running average: in simulation a 10 %-a-day average ended ~0.65 kg above the true weight on a 0.5 kg/week
  loss (1.3 kg at 1 kg/week); the fit ends within ~0.1 kg. A past day's trend can shift a little as later weigh-ins
  arrive. The weekly pace is the least-squares slope of the last 28 days (needs 3 weigh-ins over 7+ days).
- Goals keep history: saving retires the active row and inserts a new one (one active per user via a unique partial index), restoring the old row if the insert fails. `src/lib/goals.ts` owns this; onboarding and edit both go through it. A weigh-in is logged only when the weight changed.
- Macro math lives in `src/lib/nutrition.ts` (Mifflin-St Jeor BMR × activity; lose at 0.5 kg/week, gain at the
  goal's `rate_kg_per_week` (lean 0.25 / dirty 0.5, picked in the goal form), recomp at maintenance; kcal floor 1500 male / 1200 otherwise; protein 1.8 / 2.2 / 2.0 g/kg for lose / gain / recomp).
  The goal form can override protein per kg: 1.0–3.0 g/kg in 0.1 steps (app bounds; a note shows outside the usual
  1.6–2.2), and never past the point where carbs would reach 0 g. Protein comes out of carbs; kcal and fat don't move.
  There's no column for it: `savedProteinPerKg` (`src/lib/goals.ts`) reads it back as `protein_g / start_weight_kg`
  (one decimal), and a value equal to the goal's default counts as no override.
- After schema changes, run the Supabase security advisors and keep them at zero.

## Data model (tables)
profiles, goals (one active per user), weight_logs, foods, food_log_entries,
fasting_settings, fasting_logs, meal_plan_foods, meal_plan_baselines, meal_plan_quiz, user_meal_plans,
meal_plan_runs, exercises (the curated training library, public read), training_plans, workout_sessions,
workout_sets, tips (the advice database, public read), and a stub: push_tokens (a later server push for tips).

## AI work (P2+) — engineering constraints
- Call models only from Supabase Edge Functions; the API key is a function secret, never in the app. Keep JWT
  verification on and derive the user from the JWT.
- Default model `claude-opus-5-5` unless the owner chooses otherwise; check the current Claude API docs
  before writing the call (thinking/effort, refusal handling and structured-output rules changed recently).
- Training: the curated `exercises` table is the source of truth. Re-validate every exercise ID server-side;
  never show or store an exercise the library doesn't have.

## Meal plans (owner, 2026-12-07/08; board: "7-day meal plan section" -> Dietary quiz)
A Meal plans tab with four categories taken from the active goal: weight loss, maintenance, lean bulk
(`gain_muscle` at 0.25 kg/week, +275 kcal) and dirty bulk (0.5 kg/week; sweets allowed, no trans fats or seed
oils). A quiz (diet type, likes/dislikes, nutrition gaps; no allergies) feeds an agent that adapts the
category's baseline plan; code fits it to `macroTargets` and validates it. Omnivore + vegetarian; weight
loss, maintenance and lean bulk run on W1 until their own baselines exist (owner, 2026-12-09). Method, food
rules, categories, the W1 baseline, a checker and the build prompt live in `docs/meal-plans/` (start with its
README).

How it's built (2026-12-08, fitting 2026-12-09):
- **Shared rules**: `supabase/functions/_shared/meal-plan-core.ts` (no imports) holds goal → category,
  `MEAL_SHARES`, food rules (`canUse`), the baseline a plan starts from (`pickBaseline`: its own, else the
  `STAND_INS` category; vegetarian falls back to omnivore), scaling (`scaleDay`), validation (`validatePlan`, limits
  in `KCAL_TOLERANCE` / `FAT_SHARE`), rule swaps (`rankSubstitutes`), fitting a week (`fitPlan`: second snack marked
  `added`, repeated day marked `repeat_of` and picked to keep the week's food groups; `buildRulesPlan` also tries
  the next-best stand-ins), foods for the quiz's gaps (`closeGaps`, goals in `GAP_GOALS`; new items marked `gap`,
  `gapNotes` for "What we changed"; stored `source_days` stay without them), dish renaming and the "Foods you rarely
  eat" rows (`quizGaps`, `gapRows`). The app re-exports it from `src/lib/meal-plan-core.ts`; change it in one place only.
- **Edge function `meal-plan`** (JWT required, user from the JWT, deployed with `_shared`):
  `{ action: 'generate', quiz }` saves the quiz and makes a plan; `{ action: 'rescale' }` refits the active
  plan's `source_days` to the current goal without AI (dislikes, go-to foods and gaps from the saved quiz). Generate first fits the baseline with no dislikes; if even
  that can't reach the targets it answers `unsupported` / `targets` (kcal and protein) without counting a run.
  Then it gives Claude (`claude-opus-5-5`, effort medium, JSON-schema output, `npm:@anthropic-ai/sdk`) the fitted
  baseline and a coded food list (A01… approved, X01… other public generic foods, which need a reason); the server
  applies the swaps, fits and validates (`fitPlan`, which also closes the quiz's gaps), retries once with the
  errors, then falls back to `buildRulesPlan`. 3 plans per user per day (`meal_plan_runs`; runs with `outcome = 'error'` don't count).
  Secret: `ANTHROPIC_API_KEY` (set; without credit every plan is the fallback).
- **Tables** (0007): `meal_plan_foods` and approved `meal_plan_baselines` are public read, written only by
  migrations; `meal_plan_quiz`, `user_meal_plans` (one active per user) and `meal_plan_runs` are own-row read,
  written only by the function.
- **Food names (owner, 2026-12-08, 0011)**: `name_en` is English only, no Bulgarian words ("Yellow cheese", not
  "Kashkaval"); Bulgarian lives in `name_bg` and the plans' `bg` fields for later i18n. Plans and the shopping
  list show `name_en`, whose notes say how grams are measured ("White rice (cooked)"). The quiz shows `quiz_en`, a
  general name ("White rice", "Eggs", fruit and other countable foods in the plural); `in_quiz = false` keeps a
  food out of the quiz but in plans (protein bars). New approved foods need all three names.
- **App**: `(tabs)/meal-plans.tsx` (states, plan view, Log meal), `meal-quiz.tsx` and `shopping-list.tsx`
  (modals), data in `src/lib/meal-plans.ts`. The tab rescales on open when the goal targets changed; a changed
  category asks for a retake. Log meal goes through `logEntryRow` (Grams, approved names) on the plan day's
  date, limited to `diaryRange`. Shopping-list ticks live in AsyncStorage per plan and week. When the quiz can't
  make a plan, its result offers Edit answers (back to the dislikes step) when the answers can't be fitted, Try
  again (the same answers) after a server or network error, and only Close at the daily limit (429).
- New baselines are written with the owner in chat, checked with `docs/meal-plans/scale-w1.mts`-style runs and
  seeded by migration (follow 0009); new approved foods go through `approved-foods.json` →
  `build-approved-seed.mjs`.

## Training (2026-12-19; board pillar 4, Andler Checklist "Training program builder")
Pre-composed path only (rules in code, no AI yet); details in `docs/training/README.md`.
- **Library**: `exercises` rows with a `slug`, `pattern`, `mode` (reps/seconds), `gear`, `difficulty`, `rank` and
  optional `reps_low`/`reps_high`. Source: `docs/training/exercises.json` → `build-exercise-seed.mjs --write 00NN_<name>`
  (rows matched by slug; never delete one, set `is_public = false`). It's a **draft nobody has vetted** (board, Open
  decisions); the Training tab says so.
- **Plan**: `training_plans` keeps only days/gear/level/start; the workouts are computed (`buildWorkouts` in
  `src/lib/training-core.ts`, pure, no imports) from the library, those settings and the active goal's focus, and move
  on to new variants every 4 weeks from `started_on`. Change the rules there, not in screens, and run
  `node docs/training/check.mjs` after any change to them or to the library.
- **Logging**: the open workout is a draft on the phone (`andlerfit:workout:<uid>`, logic in `src/lib/workout-core.ts`)
  until Finish, which calls `log_workout` (one transaction, idempotent on the session id) with the ticked sets only.
  `last_sets` feeds each exercise's target. A set's `exercise_id` must exist in `exercises` (FK); the app never shows
  an exercise the library doesn't return. Bests come from `exercise_bests` (0018, computed, nothing stored); the
  record before today rides with the draft and `recordSets` marks the sets that beat it. With the logger off screen
  mid-rest or mid-hold, one local notification
  (`workout-alert`, channel `workout`) marks the end; it's cancelled when the logger is back, when `clearDraft` drops
  the workout and on sign-out.

## Project layout
```
src/app/            expo-router routes: (auth), (onboarding), (tabs) (index, training, meal-plans, fasting, profile),
                    add-food.tsx, food/[id].tsx (track a food), entry/[id].tsx (edit a diary entry), scan.tsx,
                    edit-goal.tsx, meal-quiz.tsx, shopping-list.tsx, workout.tsx (the workout logger),
                    weight.tsx, design-preview.tsx (dev only), index.tsx (placeholder spinner at `/`), _layout.tsx (redirect gate; registers the modals; theme →
                    navigation colors and status bar)
src/providers/      auth.tsx (session + social sign-in), theme.tsx (theme from the profile's sex, useTheme,
                    makeStyles, live preview)
src/lib/            supabase, webcrypto, nutrition, goals, food (search/portions/macros/track/favorites),
                    diary (meals, ranges, day load, entry load/update/delete), fasting (HH:MM parsing, window/ketosis times), errors,
                    notifications, dates (local ISO days, relative day labels), theme (both palettes, particle
                    colors, mascot colors), coach (what the mascots say), weight (daily weigh-ins, trend, pace,
                    load/log/delete),
                    meal-plans (load, generate/rescale, log meal, shopping list), meal-plan-core (re-export),
                    training-core (plan builder, progression; pure), training (library, plan, history, draft, save),
                    workout-core (the open workout: ticks, timers, rests; pure),
                    tips-core (which tip on which day, delivery times; pure), tips (load, settings, notifications),
                    steps-core (the week, day spans, goal, status lines; pure), steps (Core Motion: availability,
                    permission, the week's counts, live steps; the goal and hide choice on the phone),
                    account (data export, account deletion), save-file (+ .web: share sheet / download)
src/components/     kit.tsx (Screen/Button/Card/Pill/Toggle/IconButton/Ring/ProgressBar/SelectSheet/Sheet/
                    DatePickerSheet/TimePickerSheet/confirmAsync/useTween/ErrorNote; Pill is a radio for screen readers),
                    goal-form.tsx (onboarding + edit goal, live targets, protein per kg), food-form.tsx (amount,
                    portion, meal and macros: Track on food/[id], Save/Delete on entry/[id]), speedometer.tsx (fasting dial),
                    fx/particles.tsx (sparks/bubbles), mascot.tsx + mascot-art.tsx (biker, bikeress),
                    coach.tsx (mascot + speech bubble), weight-chart.tsx, weight-card.tsx (Today),
                    weigh-in-sheet.tsx, training-setup.tsx (plan settings), workout-exercise.tsx (logger card),
                    exercise-history.tsx (an exercise's record, chart and workouts), progress-chart.tsx,
                    tips-card.tsx (Profile → Daily tips), steps-card.tsx (useSteps, Today's Steps section and cards),
                    steps-sheet.tsx (the week and the goal), steps-settings.tsx (Profile → Steps)
src/types/db.ts     hand-written row types
supabase/migrations manifest + SQL
supabase/functions  food-search, meal-plan (+ prompt.ts), delete-account, _shared/meal-plan-core.ts (Deno; excluded from the
                    app tsconfig)
docs/SETUP.md       run / OAuth / builds
docs/meal-plans/    meal-plan method, categories, baseline plans, approved foods, seed builders, checkers,
                    build prompt
docs/training/      README (how plans, progression and the logger work), exercises.json (the library, DRAFT),
                    build-exercise-seed.mjs (checks it, writes seed migrations)
docs/tips/          README (daily tips), tips.json (the advice, DRAFT), build-tips-seed.mjs (checks it, writes seed
                    migrations), check.mjs (the deal, delivery times, queue upkeep)
docs/steps/         check.mjs (the week, day spans across DST, goal, status lines), hook-check.cjs (useSteps and the
                    cards on mocked modules: permission, live counts, overlapping refreshes, hiding)
```

## Do NOT touch
Other Supabase projects on this account (`imiu-map`, `motorcycle-joyride`) and the separate
`andler-riders` project. This repo and the `andler-fit` Supabase project only.

## Commits
Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`). Keep messages specific.

## Food search (hybrid: USDA + Open Food Facts)
Edge function `supabase/functions/food-search/index.ts` (deployed, JWT-required). Call it with
`supabase.functions.invoke('food-search', { body })`:
- `{ q: 'egg' }` -> USDA FoodData Central, SR Legacy + FNDDS (Foundation is left out: lab-sample names like
  "Eggs, Grade A, Large, egg white" and no portions). **Default text search.** The first item may be the
  **generic** food (below).
- `{ q: 'nutella', source: 'off' }` -> Open Food Facts text search (packaged-foods toggle).
- `{ barcode: '3017620422003' }` -> Open Food Facts product (scanner path).

Returns `{ items: Item[] }` where each item is normalized:
`{ source, externalId, foodId, name, brand, verified, generic, per100g:{kcal,protein,carbs,fat,sugars,fiber,satFat,salt}, servingSizeG, portions:[{label,grams}], imageUrl }`.
`foodId` is a stable `foods` row (the function upserts USDA/OFF results via service role) — use it for logging and favorites.

**Generic foods (owner, 2026-11-21: "Egg" with Small/Medium/Large, not a list of egg variants).** USDA text
search picks the plain version of the query automatically (no curated list, by the owner's choice): the
description's first segment must be only query words, every query word must appear, it needs a `raw…`/`whole…`
segment (or a one-segment name), and processed forms (dried, juice, oil, …) are skipped unless asked for. It's
named after the query ("Egg", "Chicken breast"), gets USDA's full portion list from `/food/{id}` (sizes ordered
Small → Jumbo), and is saved with `foods.is_generic = true`; from then on that row keeps its name and portions
and is found without extra USDA calls: any generic whose name holds every query word is reused ("rice" ->
"White rice (cooked)", "eggs" -> "Egg"). Generic rows keep their name/portions wherever they appear, so later
searches or barcode scans never overwrite them. **Dry staples** (rice, pasta, oats, lentils, beans, quinoa, …):
USDA's raw entries are dry weight (raw rice 360 kcal/100 g vs ~130 cooked), so the pick skips raw/dry ones,
takes the plain cooked entry and names it "<query> (cooked)". Quality still varies (e.g. "chicken breast" has
one portion).

**Hand-set generics (owner, 2026-11-21, migration 0006):** "White rice (cooked)" (USDA FNDDS 2708408, 129 kcal,
1 cup cooked = 158 g) and "Basmati rice (cooked)" (USDA has no basmati: Open Food Facts 20720155, Lidl's cooked
label values, 125 kcal; Grams only, shows the Open Food Facts badge). `search_foods` lists generic rows of any
source in the default search. To add another must-have food, follow 0006 (upsert by `(source, external_id)`
with `is_generic = true`). USDA's gateway sometimes answers valid requests with an nginx 400, so search
is a POST with a JSON body and 400/5xx are retried once.

Client rules:
- **Live search (owner, 2026-11-21):** while typing (2+ letters, 250 ms pause) the app calls the `search_foods`
  RPC over our own `foods` table (generic rows first; trigram index). Never call USDA/OFF per keystroke: OFF text
  is ~10 req/min and USDA ~1,000/hour on one key shared by all users. USDA/OFF run on keyboard **Search**
  (debounced, same query not re-sent within 5 s); results merge as generic first, then Search results, then
  live-only matches.
- Default portion: Medium when the food has sizes, else its first named portion.
- Compute logged macros client-side: `per100g * grams / 100`. Store the chosen portion label in `food_log_entries.serving_label`.
- USDA key: the `USDA_FDC_API_KEY` edge-function secret (set 2026-11-21) is required; there's no DEMO_KEY fallback,
  and USDA errors (missing key, 403, 429) come back as a search error rather than empty results.
- **Grams default to 0 (owner, 2026-11-21):** whenever the portion is Grams (no named portions, or the user
  switches to it) the amount field starts empty with a "0" placeholder, so the user types without deleting digits.
  Search rows for such foods show kcal per 100 g, and their + opens the detail screen instead of quick-adding.

## Data model additions (0003–0006)
- `foods.portions` jsonb (named portions), unique `(source, external_id)` for upserts (0004 made it non-partial).
- `food_favorites(user_id, food_id)` with RLS.
- `food_log_entries.serving_label`.
- 0005: `foods.is_generic`; `search_foods(q, packaged, lim)` RPC (security invoker, RLS applies); clients may
  only insert/update **private** custom foods (`not is_public and not is_generic`), since search shows every
  public row to every user; `foods` policies use `(select auth.uid())`.
- 0006: the two rice generics above; `search_foods` includes generic rows of any source when not packaged.
