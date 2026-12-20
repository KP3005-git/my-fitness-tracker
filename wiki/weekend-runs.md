# Weekend run logging

Issue #86 adds a run logger to Today on Saturdays and Sundays, including dates picked from the existing workout date selector. Each weekend date supports one editable run with positive decimal miles, optional elapsed time (mm:ss), calculated pace (min/mi), and optional notes.

## Attendance

A weekend run of at least 1.0 mi earns a star on the History page's Gym attendance calendar and counts as one attendance day. Lifting and a qualifying run on the same date count once, with both the gym color and star visible. Shorter runs earn no star. Rest and optional days preserve the streak.

## Storage and Sheet sync

- [weekend-runs.js](../src/weekend-runs.js) validates runs and formats the existing Log row contract.
- [storage.js](../src/storage.js) stores a dedicated run record per date using the existing offline-first field store.
- [sync.js](../src/sync.js) enrolls each run in the existing writeback queue with ID `titan:["YYYY-MM-DD","Weekend Run",1]`. Weight is numeric miles, weight note is `mi` or `mi · mm:ss`, reps is 1, and notes contain the user's text. Versioned edits and removals use the same ID. The Apps Script endpoint requires no changes.
- [sheet.js](../src/sheet.js) reads runs and removal tombstones from the Log CSV. Hydration preserves pending device changes and uses revisions to accept newer synced changes. Bundled or cached lift-shaped run rows are normalized before history and avatar calculations.
- Delete run removes just the run. Delete workout removes any run and logged lifts in scope on the date, while preserving check-in data.

Tests: [weekend-runs.test.js](../test/weekend-runs.test.js) and [phone-390.mjs](../e2e/phone-390.mjs).
