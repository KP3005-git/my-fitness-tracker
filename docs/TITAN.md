# Updating My Fitness Tracker

## Live Google Sheet

Edit the existing **Workouts**, **Log** and **Next Targets** tabs in TITAN Lift Log - Kaelen. Keep the tabs in place so their numeric tab IDs stay stable. The app reads each tab independently on open, workout date change, reconnect, and return to the app. Reload to fetch edits immediately. A valid sheet workout takes precedence over the dated repository workout and weekly template. Empty Log and Next Targets tabs preserve a previously populated device cache and display a warning. Invalid rows are skipped and counted. If Google’s fallback CSV has blank loads or set counts, the Log banner identifies the problem and uses the last complete copy when available. A missing date falls back to repository programming. On a failed or malformed response, the tracker uses that tab’s last valid offline copy, then the bundled JSON. The sync note identifies the source.

For anonymous access, open the workbook, choose **Share → General access → Anyone with the link → Viewer → Done**. This grants read access to the whole workbook. Keep the spreadsheet editable only by its owners and TITAN.

**Workouts header row** (one exercise per row):

```text
Date | Title | Order | Block ID | Block Type | Rounds | Exercise | Exercise ID | Item ID | Sets | Rep Min | Rep Max | Weight lb | Weight Note | Rest Sec | RIR | Laterality | Cues | Swap | Warm-up | Warm-up Min | Abs | Coach Note | Split | Minutes | Progression Rule | Last Session | Goal | Demo | Quote | Quote Author
```

Add the optional **Demo** header immediately after Goal. Set it to a mapped exercise ID, a local image path such as `demos/library/leg-extension.gif`, or a full HTTPS image/GIF URL. Leave it blank for automatic matching. The [per-exercise credits](../demos/CREDITS.md) list the bundled assets.

Use ISO dates and a unique numeric Order per date. For each standalone lift use a unique Block ID and Block Type `exercise`. For a superset or circuit, repeat the Block ID, Block Type, Rounds and Rest Sec across its rows, and give each item a distinct Item ID. Leave unknown loads blank. Exercise ID refers to the catalog. Put shared day fields (Title, Split, Minutes, Warm-up, Warm-up Min, Coach Note, Progression Rule and Abs) on the first row. Abs accepts a v1 JSON object with rounds and items. The [complete example rows](workouts-example.csv) include a straight set, a two-exercise superset, and an abs block.

Keep the Log and Next Targets headers from the original CSV exports. For automatic appends, add Set ID and Set digest to the Log as described in the [setup guide](../README.md#automatic-log-sync). Keep these columns with their rows when sorting. The manual workflow below also maintains the bundled fallback.

TITAN maintains dated workouts, accepted lift history, and next targets. Open a GitHub issue titled `[TITAN] ...` for code changes. Pull before editing or pushing. Data committed here is public.

### Reconciling and deleting logged sets

When dated programming replaces a weekly template or its Item ID changes, the tracker moves saved sets to the matching exercise on that date. Matching set numbers, loads and reps let it link an older local lift to the Log. Ambiguous exercise matches or conflicting sets stay available as separate entries. Once a Set ID has been sent or found in the Log, edits and retries keep that ID. A matching Log read can confirm a set even when the writer’s acknowledgment was lost.

Tap the trash icon by a set, **Delete lift** under an additional lift, or **Delete workout** in the workout plan. History also offers **Delete entries** for manageable Log sets and workouts. Each action asks for confirmation. Deleting a workout clears its lift data and preserves the check-in, including bodyweight and soreness.

The tracker queues a removal for enrolled or synced sets using their existing Set IDs. The writer marks the row **Removed in tracker**, sets **Sets** to 0 and clears the reps. The row stays in the sheet and disappears from the tracker’s Log view. Re-entering a set can restore the row with the same Set ID. Historical Log rows without a Set ID stay read-only.

## Daily workout contract (v1)

Write `data/workouts/YYYY-MM-DD.json`. The three required fields are numeric `schemaVersion: 1`, a valid calendar `date` identical to the filename, and an ordered `blocks` array. An empty array is valid. A dated workout takes priority over today's weekly template. The sample has its own date.

| Object | Fields and types |
| --- | --- |
| Workout | Optional text fields: `id`, `title`, `split`, `coachNote`, `progressionRule`. Optional nonnegative number: `estimatedMinutes`. Optional objects: `warmup`, `abs`. |
| Warm-up | `instructions` (text), `durationMin` (nonnegative number). |
| Exercise | Supply at least one nonempty string among `id`, `exerciseId`, and `name`. Use a stable block ID and the catalog exercise ID for consistent logging. Set `type` to `exercise` for a standalone lift. `weightLb` is a nonnegative number or null. `sets`, `repMin`, `repMax`, `restSec` are nonnegative integers. `rir` is a nonnegative number or text range. `laterality` is `unilateral` for separate right/left inputs or `bilateral` for one rep count. `weightNote`, `cues`, `sideNote`, `swap`, `lastSession`, `goal`, and `demo` are optional text. |
| Group | `type` is `superset` or `circuit`. Supply an `items` array of exercises. Assign a stable `id`. Optional `rounds` and `restSec` are nonnegative integers inherited by items without their own values. |
| Abs | Optional nonnegative integer `rounds` and `restSec`; `items` is an array of objects with text `exerciseId` and/or `name` and a `reps` count or text prescription. |

Optional prescription fields can be omitted or null. Keep unknown loads null. The app and push check use the same [workout validator](../src/model.js).

### Example for `data/workouts/2030-04-02.json`

```json
{
  "schemaVersion": 1,
  "date": "2030-04-02",
  "id": "pull-a",
  "title": "Pull and accessories",
  "split": "back",
  "warmup": {"durationMin": 5, "instructions": "Easy row"},
  "blocks": [
    {"type": "exercise", "id": "pull", "exerciseId": "deadlift", "name": "Barbell deadlift",
     "sets": 3, "repMin": 6, "repMax": 8, "weightLb": 95, "restSec": 120,
     "rir": "1–2", "laterality": "bilateral", "cues": "Reset between reps", "swap": "Smith machine RDL"},
    {"type": "superset", "id": "pair", "rounds": 3, "restSec": 75, "items": [
      {"id": "row", "exerciseId": "single-arm-hammer-strength-row", "name": "Single-arm row",
       "weightLb": null, "laterality": "unilateral", "repMin": 8, "repMax": 10, "sideNote": "Log each side"},
      {"id": "face-pull", "exerciseId": "face-pull", "name": "Face pull", "repMin": 10, "repMax": 12}
    ]}
  ],
  "abs": {"rounds": 2, "restSec": 45, "items": [{"exerciseId": "cable-crunch", "name": "Cable crunch", "reps": 12}]}
}
```

## History and targets

**Gym attendance** sits at the top of History. The calendar marks each Indianapolis date with at least one logged set from device or accepted TITAN history, including cached history when offline. Multiple lifts on the same date count as one gym day.

The current and best streaks count gym days. The weekly templates define planned training by prescribed lifts or ab exercises. The current weekend templates leave cardio and abs self-directed, so attendance treats those days as optional. Unlogged rest and optional days preserve both streak counters, and a workout on any day adds to the gym streak. An unlogged planned training day breaks the gym streak and adds to **Missed in a row** after the date ends. The next logged workout resets that counter. Tracking starts with the first recorded gym day.

For a Sheet refresh, save the complete CSV exports to `imports/Log.csv` and `imports/Next Targets.csv`, then run `python scripts/import_sheet.py`. This replaces both feeds, resolves aliases in `data/exercises.json`, and applies labeled target revisions. Keep the Sheet current when making direct JSON edits so the next import retains them.

For an accepted set, append a row to `entries` in `data/log.json`, for example `{"date":"2030-04-02","exerciseId":"deadlift","weightLb":95,"sets":1,"reps":[8]}`. Group multiple sets of the same lift into its reps array. Use `{"right":[8],"left":[7]}` for per-side reps. For varying loads add `setDetails`, e.g. `[{"set":1,"weightLb":95,"reps":8},{"set":2,"weightLb":100,"reps":6}]`, alongside `"reps":[8,6]`.

For a target update, replace the row for that exercise in `targets` in `data/targets.json`, for example `{"exerciseId":"deadlift","name":"Barbell deadlift","nextWeightLb":100,"targetSets":3,"targetReps":"6-8","rule":"Reach 3x8 before increasing"}`. Set `nextWeightText` for ranges, per-side loads, or other display details and update it whenever the load changes. Both feed roots require numeric `schemaVersion: 1`.

Run `node scripts/validate-data.mjs` before committing. Push to main to deploy through Pages. Actions validates every push and pull request and blocks deployment if validation fails.

## Avatar profile

Open **Avatar** in the tracker dock to see Kaelen’s portrait, stage progress, Level, XP, Strength, and Body. **History** shows the same numbers in a compact summary that links to the profile. The app computes Level and XP from workout XP and Strength from logged lifts. Body uses waist-to-height when waist is available and falls back to BMI. The tracker adds an up or down arrow when a stat changes from its last reading on this device. XP displays the current level’s remainder and tracks changes in total XP. Portrait progress displays the percentage within the current stage and tracks percentage points across completed stages.

In TITAN Lift Log - Kaelen, use **Avatar** for portrait overrides and notes, and **Avatar Config** and **Avatar Standards** for scoring inputs. Keep Workouts, Log, Next Targets, and Motivation Media in place with their existing names and tab IDs. The tracker reads the avatar tabs by name on open, reload, reconnect, and return to the app. It stores the last successful parse of each tab for offline use.

### Avatar

```text
Date | Notes | Stage
```

Use one row per calendar day, with the Date formatted as ISO `YYYY-MM-DD`. The tracker reads only Notes and Stage from the newest valid date through today in its Indianapolis time zone. For duplicate dates, the last row for that date wins. Use a short Notes entry for coaching context or a portrait override.

Leave Stage blank to select the current portrait and calculate next-stage progress using `(2 × Strength + Body) / 3` from the tracker’s computed scores. For example, a score of 45 shows Stage 5/10, Built, with 50% progress toward Strong. Set Stage to `rookie`, `lean`, `lean-built`, `athletic`, `built`, `strong`, `shredded`, `built-king`, `king`, or `titan` to lock the portrait. The tracker accepts any casing and trims surrounding spaces. An unknown ID uses the computed stage. The Avatar page labels an active lock and hides next-stage progress. Existing Stage IDs still work without any sheet or Avatar Config changes.

### Avatar Config

```text
Key | Value | Notes
```

| Key | Default | Meaning |
| --- | --- | --- |
| bodyweightLb | 210 | Current bodyweight in pounds for Strength and the BMI fallback |
| heightIn | 74 | Height in inches for Body |
| waistIn | blank | Waist in inches for waist-to-height Body scoring |
| windowDays | 28 | Strength lookback from the latest logged date |
| strengthGraceDays | 21 | Full days of idle grace for Strength |
| strengthDailyLoss | 0.003 | Fraction of Strength lost per day after grace |

Keep bodyweight in **Avatar Config**. The phone check-in is device-local. The app ignores unknown Config keys.

### Avatar Standards

```text
Exercise ID | Name | Kind | Beginner | Novice | Intermediate | Advanced | Elite | Weight | In Strength | Notes
```

Use catalog IDs and `barbell` or `machine` for Kind. Enter the five ascending e1RM tiers in pounds for the configured bodyweight and sex. Use a nonnegative contribution Weight and set In Strength to `Y` for included lifts. Blank tiers, a zero Weight, or `N` exclude a lift. The tracker uses the seed tiers below when a standards table is unavailable. These are the issue's Strength Level tiers for a 210 lb adult male.

| Exercise ID | Name | Kind | Beginner | Novice | Intermediate | Advanced | Elite | Weight | In Strength | Notes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| bench-press | Barbell bench press | barbell | 153 | 199 | 254 | 315 | 380 | 1 | Y | |
| barbell-incline-bench | Barbell incline bench press | barbell | 138 | 179 | 228 | 283 | 340 | 1 | Y | |
| deadlift | Barbell deadlift | barbell | 239 | 312 | 398 | 494 | 596 | 1 | Y | |
| seated-barbell-shoulder-press | Seated barbell shoulder press | barbell | 91 | 123 | 163 | 207 | 254 | 1 | Y | Standing press tiers until seated standards are available |
| lat-pull-down | Lat pulldown | machine | 121 | 161 | 210 | 264 | 322 | 0.5 | Y | Cable stack |
| close-grip-bench-press | Close-grip bench press | barbell | | | | | | 0 | N | Overlaps bench |
| hack-squat | Hack squat | machine | | | | | | 0 | N | Requires its own machine tiers |
| leg-press | Leg press | machine | | | | | | 0 | N | Requires its own machine tiers |

### Strength scoring

1. Find the latest logged lifting date through today. Keep sets whose date is fewer than `windowDays` before it. Use positive logged loads and reps, and take each eligible lift’s best Epley e1RM, `weightLb × (1 + reps / 30)`. Omit missing lifts from the average. Use exact exercise IDs. Hack squat, leg press, and belt squat need their own machine tiers. A unilateral lift needs its own tiers and uses the best per-side e1RM.
2. For the lifts below, the app multiplies the current Config `bodyweightLb` by the two ratios at score time. It applies the anchors even when Avatar Standards still contains the original Strength Level pounds. The app scales Beginner and Novice by the new Intermediate load divided by the original Intermediate load, and Elite by the new Advanced load divided by the original Advanced load.

   | Lift | Intermediate (50) | Advanced (75) |
   | --- | ---: | ---: |
   | Bench press | 1.0× | 1.5× |
   | Deadlift | 1.75× | 2.5× |
   | Barbell squat, when an enabled `barbell-squat` standard exists | 1.5× | 2.0× |

3. For other lifts, compare `e1RM / bodyweightLb` to the tier loads divided by their reference bodyweight. The reference is the Config bodyweight for sheet standards, or 210 lb for the seed table. For all lifts, linearly interpolate between zero (0), Beginner (10), Novice (25), Intermediate (50), Advanced (75), and Elite (90). Above Elite, interpolate to 100 at 115% of the Elite load and cap the score at 100.
4. Take the weighted mean of the available lift scores and multiply by `(1 − strengthDailyLoss) ** max(0, idleDays − strengthGraceDays)`. Idle days are calendar days since the latest logged lifting date.

### Strength display tiers

The Avatar label, eight bar segments, and next-tier hint use the same `STRENGTH_TIERS` constant. The score beside the label is rounded. The tier and segment fill use the raw score, and the hint rounds the remaining distance up to a whole point.

| Tier | Strength score |
| --- | ---: |
| Untrained | 0–<12 |
| Beginner | 12–<25 |
| Novice I | 25–<37 |
| Novice II | 37–<50 |
| Intermediate I | 50–<62 |
| Intermediate II | 62–<75 |
| Advanced | 75–<88 |
| Elite | 88–100 |

### Daily quote and Motivation Media

On **Workouts** (gid `261126`), put the optional **Quote** and **Quote Author** on the first exercise row for each date. Enter plain text, with the author's name in its own cell. For example, enter “Give this set your full attention.” in Quote and “TITAN” in Quote Author. Leave both blank on subsequent rows. Today shows the daily quote once near the coach note and saves it with the dated workout for offline use. A blank author credits TITAN. Leave Quote blank to omit the daily card. After a set is logged, the space under that lift’s directive shows a line from the built-in between-sets pool when another set remains. The workout date determines the pool order, which stays stable across reloads.

On **Motivation Media**, use one public post per row. Use the full post URL copied from the browser and these headers:

| URL | Type | Title | Active | Added |
| --- | --- | --- | --- | --- |
| https://www.youtube.com/shorts/C-FWsRSLNQM | pre-set | Split jerk · Get off your toes | Y | 2026-11-28 |

Use `walk-in` for longer listening and `pre-set` for short clips. Set Active to `N` to hide a row. Added is optional. The page reads this tab by name each time you open it. Supported URLs include TikTok videos, Instagram posts or reels, YouTube videos or Shorts, Spotify tracks, albums, playlists or episodes, and SoundCloud tracks or sets. Use full post URLs for shortened TikTok and Instagram share links. Playback uses each provider’s player and can depend on region, account and embedding settings. Offline, the tracker shows the last saved list or the bundled starter picks.

## Apple Health tab (read-only)

King Maker shows Kaelen's Apple Health numbers on the **Health** page. The app only reads them. Nothing is ever written back to Apple Health, and a web app cannot read HealthKit itself. TITAN reads the iPhone and hands each day's values to Forge, who appends the row to the **Health** tab of the same workbook (TITAN Lift Log - Kaelen, sheet ID `19g00bi2iWNW5839rfUSRChroWvTohMUhAPt_TzBrm8w`). The tracker reads it like Coach Comments, through `/gviz/tq?tqx=out:csv&headers=1&sheet=Health`, and keeps the last good copy for offline use.

One row per day, header row exactly:

```text
date | steps | active_energy_kcal | exercise_min | resting_hr_bpm | updated_at
```

| Column | Format |
| --- | --- |
| `date` | `YYYY-MM-DD`, America/Indianapolis day. Store as plain text. `M/D/YYYY` is also read. |
| `steps`, `active_energy_kcal`, `exercise_min`, `resting_hr_bpm` | Plain numbers. Leave a cell **blank** when Health has no value. A blank is a gap, never zero. |
| `updated_at` | When the row was written, ISO with offset, e.g. `2026-12-12T08:47:00-05:00`. The newest one is the page's "Last synced". |

Example row: `2026-12-11,6884,398,5,58,2026-12-12T08:47:00-05:00`. A repeated date keeps the last row, so re-writing a day updates it. A missing, empty, or malformed tab shows **No Health data yet**. Days with no row show as gaps in the 7-day trends.
