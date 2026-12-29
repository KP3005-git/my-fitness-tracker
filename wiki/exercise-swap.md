# Exercise swaps on Today

Tap **Swap** on a standalone lift, superset item or circuit item, then tap a replacement. The picker lists recent choices for that planned exercise, TITAN’s suggestions and exercises for the same primary muscle. The full library follows those suggestions, including when a muscle tag is missing. Search by name or alias, or type a new name and tap **Custom**. See [TITAN’s Workouts guide](../docs/TITAN.md) for the existing Swap cell and optional Alternatives column.

- [Session state](../src/exercise-swap.js) saves the replacement by date and lift key in the offline field store. The planned metadata still identifies the lift during [reconciliation](../src/sync.js). Local storage keeps recent suggestions across sessions.
- The [Today card](../src/app.js) shows the replacement movement and latest prior load, falling back to the planned load. Undo restores the plan immediately before logging and asks for confirmation once a set exists. Logged reps, loads and user notes stay with their set numbers.
- [Log writeback](../src/sync.js) uses the replacement for Exercise and prefixes Notes with `swapped from <planned exercise>`. Undo sends the planned name and the user’s notes. Both edits reuse the original Set ID, including any alias from reconciliation. On an explicit swap the app can recover missing sets from a cached Log with matching date, lift key and Set IDs. Existing device drafts and queued removals take priority.

[Unit tests](../test/exercise-swap.test.js) · [Phone screenshots](../docs/screenshots/exercise-swap/)
