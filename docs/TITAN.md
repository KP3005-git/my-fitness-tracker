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

For a Sheet refresh, save the complete CSV exports to `imports/Log.csv` and `imports/Next Targets.csv`, then run `python scripts/import_sheet.py`. This replaces both feeds, resolves aliases in `data/exercises.json`, and applies labeled target revisions. Keep the Sheet current when making direct JSON edits so the next import retains them.

For an accepted set, append a row to `entries` in `data/log.json`, for example `{"date":"2030-04-02","exerciseId":"deadlift","weightLb":95,"sets":1,"reps":[8]}`. Group multiple sets of the same lift into its reps array. Use `{"right":[8],"left":[7]}` for per-side reps. For varying loads add `setDetails`, e.g. `[{"set":1,"weightLb":95,"reps":8},{"set":2,"weightLb":100,"reps":6}]`, alongside `"reps":[8,6]`.

For a target update, replace the row for that exercise in `targets` in `data/targets.json`, for example `{"exerciseId":"deadlift","name":"Barbell deadlift","nextWeightLb":100,"targetSets":3,"targetReps":"6-8","rule":"Reach 3x8 before increasing"}`. Set `nextWeightText` for ranges, per-side loads, or other display details and update it whenever the load changes. Both feed roots require numeric `schemaVersion: 1`.

Run `node scripts/validate-data.mjs` before committing. Push to main to deploy through Pages. Actions validates every push and pull request and blocks deployment if validation fails.

## Daily Avatar profile

Open **Avatar** in the tracker dock to see Kaelen’s portrait, stage progress, Level, XP, Strength, and Size. **History** shows the same numbers in a compact summary that links to the profile. The tracker compares the displayed numbers with the last ones shown on this device and adds an up or down arrow when they change. This also applies to fallback scores and decay.

In TITAN Lift Log - Kaelen, use **Avatar**, **Avatar Config**, and **Avatar Standards** to provide the daily scores. Keep Workouts, Log, Next Targets, and Motivation Media in place with their existing names and tab IDs. The tracker reads the avatar tabs by name on open, reload, reconnect, and return to the app. It stores the last successful parse of each tab for offline use.

### Avatar

```text
Date | Strength | Size | Level | XP | Bodyweight lb | Age | Notes | Stage | Source
```

Use one row per calendar day, with the Date formatted as ISO `YYYY-MM-DD`. The tracker uses the newest valid date through today in its Indianapolis time zone. For duplicate dates, the last row for that date wins. Strength and Size are numbers from 0 to 100, Level is an integer of at least 1, and XP is a number from 0 to 99. The tracker uses these values as written, with rounded Strength, Size, and XP labels. Include the bodyweight used for the score. Age and Notes are optional. Use a short Notes entry for scoring judgments or intentional overrides.

Leave Stage blank to select and crossfade portraits using a weighted average of Strength and Size. With equal weights, Strength 29 and Size 61 give a progress score of 45, so Avatar shows Built and 25% progress toward Built King. Set Stage to `lean`, `lean-built`, `built`, `built-king`, or `king` on a fresh row to lock the portrait to that stage. The Avatar page labels the lock and hides next-stage progress while it is active. Use `titan` for Source on daily rows. The tracker uses the Log fallback when there is no valid row or when the newest valid date is more than `staleDays` old. Avatar labels a stale score.

### Avatar Config

```text
Key | Value | Notes
```

| Key | Default | Meaning |
| --- | --- | --- |
| bodyweightLb | 210 | Reference bodyweight for the sheet standards and the first fallback when a row lacks bodyweight |
| age | 26 | Age used for the daily score |
| sex | male | Profile documentation for the standards |
| windowDays | 28 | Lookback from the latest logged date for Strength and Size |
| strengthGraceDays | 21 | Full days of idle grace for Strength |
| strengthDailyLoss | 0.003 | Fraction of Strength lost per day after grace |
| sizeGraceDays | 56 | Full days of idle grace for Size |
| sizeDailyLoss | 0.0015 | Fraction of Size lost per day after grace |
| weeklyVolume | 45000 | Weekly Size volume target in lb × reps |
| weeklySessions | 4 | Weekly Size session target |
| volumeShare | 0.7 | Weight on volume in Size |
| stageStrengthWeight | 1 | Strength weight for portrait stage selection and crossfade |
| stageSizeWeight | 1 | Size weight for portrait stage selection and crossfade |
| pointsPerLevel | 5 | Points needed per level |
| minLiftsForStrength | 2 | Below this, still score and note the small sample in Notes |
| staleDays | 3 | Maximum age of a sheet score in days |

Keep bodyweight in **Avatar Config** and on **each Avatar row**. The phone check-in is device-local. The app ignores unknown Config keys.

Portrait weights must be finite, nonnegative numbers. The tracker divides the weighted score by the sum of the weights. Missing or invalid weights use their defaults. If both weights are zero, the tracker uses the default equal blend.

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

### Scoring and daily workflow

1. If needed, create the three tabs with the headers above. Fill Config and seed Standards at 210 lb until bodyweight is confirmed. When bodyweight changes enough to retune the tiers, update Config and Standards together.
2. Each morning or after that day’s lifts are logged, recompute the scores below. Update today’s Avatar row if it exists, or append it. Keep prior days. Set Source to `titan` and add the bodyweight and age used. If you override a score or progression value, explain it in Notes. On the first row, explain the one-time level drop from the move to bodyweight-relative Strength.

Apply this formula for the daily row. The tracker uses the same calculation for fallback, with local unsynced sets included in its Log history.

1. Use the intended Avatar bodyweight, Config `bodyweightLb`, or the latest device check-in, in that order. If all three are blank, use 210 lb and note the default. Use the Avatar or Config age for the daily record. Scoring leaves the age factor at 1, including under age 40.
2. Find the latest logged date through today. Keep sets whose date is fewer than `windowDays` before it. Use positive logged loads and reps, and take each eligible lift’s best Epley e1RM, `weightLb × (1 + reps / 30)`. Omit missing lifts from the average. Use exact exercise IDs. Hack squat, leg press, and belt squat need their own machine tiers. A unilateral lift needs its own tiers and uses the best per-side e1RM.
3. Compare `e1RM / bodyweightLb` to the tier loads divided by their reference bodyweight. The reference is the Config bodyweight for sheet standards, or 210 lb for the seed table. Linearly interpolate between zero (0), Beginner (10), Novice (25), Intermediate (50), Advanced (75), and Elite (90). Above Elite, use `min(100, 90 + 10 × (ratio − eliteRatio) / (0.15 × eliteRatio))`.
4. Take the weighted mean of the available lift scores and multiply by `(1 − strengthDailyLoss) ** max(0, idleDays − strengthGraceDays)`. Idle days are calendar days since the latest logged date. If fewer than `minLiftsForStrength` lifts contribute, record that in Notes.
5. Set `weeks = windowDays / 7`. Divide window volume (sum of lb × reps) by `weeks × weeklyVolume`, and distinct training dates by `weeks × weeklySessions`. Cap each ratio at 1. Size is `100 × (volumeShare × volumeRatio + (1 − volumeShare) × sessionRatio)`, multiplied by `(1 − sizeDailyLoss) ** max(0, idleDays − sizeGraceDays)`.
6. Set `points = (Strength + Size) / 2`, Level to `1 + floor(points / pointsPerLevel)`, and XP to `floor(100 × (points % pointsPerLevel) / pointsPerLevel)`. Write the results to today’s Avatar row.

### Daily quote and Motivation Media

On **Workouts** (gid `261126`), put the optional **Quote** and **Quote Author** on the first exercise row for each date. Enter plain text, with the author's name in its own cell. For example, enter “Give this set your full attention.” in Quote and “TITAN” in Quote Author. Leave both blank on subsequent rows. Today shows the daily quote once near the coach note and saves it with the dated workout for offline use. A blank author credits TITAN. Leave Quote blank to omit the daily card. After a set is logged, the space under that lift’s directive shows a line from the built-in between-sets pool when another set remains. The workout date determines the pool order, which stays stable across reloads.

On **Motivation Media**, use one public post per row. Use the full post URL copied from the browser and these headers:

| URL | Type | Title | Active | Added |
| --- | --- | --- | --- | --- |
| https://www.youtube.com/shorts/C-FWsRSLNQM | pre-set | Split jerk · Get off your toes | Y | 2026-11-28 |

Use `walk-in` for longer listening and `pre-set` for short clips. Set Active to `N` to hide a row. Added is optional. The page reads this tab by name each time you open it. Supported URLs include TikTok videos, Instagram posts or reels, YouTube videos or Shorts, Spotify tracks, albums, playlists or episodes, and SoundCloud tracks or sets. Use full post URLs for shortened TikTok and Instagram share links. Playback uses each provider’s player and can depend on region, account and embedding settings. Offline, the tracker shows the last saved list or the bundled starter picks.
