# AGENTS.md — My Fitness Tracker

Rules for every coding agent working in this repo (Codex, Cursor, gstack, and others).

## Repo rules

- PRs with UI changes must include 390px phone-width before/after screenshots.
- Agents NEVER merge PRs. Kaelen approves and merges by default. This overrides `$gstack-ship`, `/gstack-ship`, or any other skill's merge or auto-land step: open the PR, then stop and leave the merge to Kaelen.
- Bug fixes ship with a regression test that fails on `main` and passes on the branch, and the `bug` label goes on the issue and the PR. See [docs/BUGS.md](docs/BUGS.md).
- Do not deploy, publish, or enable GitHub Pages unless Kaelen explicitly says so.
- Project skills live in `.agents/skills/` (Codex) and `.cursor/skills/` (Cursor). Keep the two folders identical.

## Project wiki (LLM Wiki pattern)

This repo keeps a persistent project wiki in [`wiki/`](wiki/index.md), following Andrej Karpathy's LLM Wiki pattern (https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f). The wiki is the project's long-term memory across sessions: read it before starting work, and keep it current as work lands.

### Structure

- `wiki/index.md` — content catalog: every wiki page with a link and a one-line summary, plus pointers to the repo's key docs. Read this first when answering questions about the project.
- `wiki/log.md` — append-only chronological log. Each entry starts with `## [YYYY-MM-DD] <operation> | <title>` so it can be grepped (`grep "^## \[" wiki/log.md | tail -5`). Never edit or delete past entries.
- `wiki/<topic>.md` — topic pages (architecture, features, decisions, known issues, glossary). Create a page when a topic comes up more than once; link related pages to each other.

### Conventions

- Write only facts grounded in the repo, its history, or Kaelen's instructions. Do not invent details; mark unknowns as open questions.
- Keep pages short and link to source files instead of copying them.
- Never put secrets, credentials, or personal financial data in the wiki.
- Wiki updates ride along in the same PR as the work they describe.

### Operations

- **Ingest** — when new information arrives (a merged feature, a decision from Kaelen, a bug post-mortem, a new doc): update or create the relevant topic pages, refresh `wiki/index.md`, fix cross-links, and append an entry to `wiki/log.md`.
- **Query** — when asked about the project: read `wiki/index.md` first, then the relevant pages, and answer with links to those pages or source files. If the answer is a lasting result (a comparison, an analysis, a decision), offer to file it back as a wiki page.
- **Lint** — periodically health-check the wiki: contradictions between pages, stale claims superseded by newer changes, orphan pages with no inbound links, missing cross-references, and topics that deserve their own page. Fix what is clear, list the rest, and append a `lint` entry to `wiki/log.md`.
