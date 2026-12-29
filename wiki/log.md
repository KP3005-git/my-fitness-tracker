# My Fitness Tracker wiki — log

Append-only. Newest entries go at the bottom. Format: `## [YYYY-MM-DD] <operation> | <title>`.

## [2026-12-17] ingest | Wiki created

- Created `wiki/index.md` and `wiki/log.md`, and added the wiki schema to `AGENTS.md`, following Karpathy's LLM Wiki pattern.
- Installed all 27 stable Matt Pocock skills (engineering and productivity) in `.agents/skills/` and `.cursor/skills/`, keeping the repo's `pr` rule (phone-width screenshots, agents never merge).

## [2026-12-20] ingest | Weekend run logging (issue #86)

- Added the weekend Today logger, attendance star and streak credit at 1.0 mi, and offline-first storage.
- Reused Log writeback and revisioned removal; added CSV run hydration with exclusion from lift and avatar calculations.
- Documented the behavior in [weekend-runs.md](weekend-runs.md).

## [2026-12-29] ingest | Exercise swap (issue #88)

- Added the Today picker, device suggestions and undo for one session lift at a time.
- Documented [exercise swaps](exercise-swap.md), the optional Workouts column and Set ID reuse on Log edits.
