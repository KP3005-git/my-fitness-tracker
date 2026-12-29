# My Fitness Tracker wiki — index

Persistent project context for My Fitness Tracker, maintained by agents under the rules in [AGENTS.md](../AGENTS.md). Start here, then open the topic page you need.

## Overview

- Mobile, offline workout log for TITAN's programming. Today is used at the rack to enter reps and start Rest; each input saves on the device. History combines TITAN's accepted records with local sets and links to the Avatar profile. Next Targets shows TITAN's current prescription and the latest logged performance.
- Vanilla app with zero npm dependencies; the deployable site is the contents of dist/. Needs Node.js 22 or newer.
- Local checks: npm ci, npm test, npm run build, npm run test:phone, npm run validate-data.

## Wiki pages

- [log.md](log.md) — append-only chronological log of wiki changes.

- [exercise-swap.md](exercise-swap.md) — session swaps on Today, TITAN suggestions, undo and Log updates.
- [weekend-runs.md](weekend-runs.md) — weekend run logging, attendance stars, offline storage, and Sheet sync.

## Key repo docs

- [README.md](../README.md) — project overview and setup
- [docs/BUGS.md](../docs/BUGS.md) — bug rules
- [docs/TITAN.md](../docs/TITAN.md) — TITAN notes
- [docs/screenshots/](../docs/screenshots/) — PR screenshots
- [AGENTS.md](../AGENTS.md) — agent rules and wiki schema.
