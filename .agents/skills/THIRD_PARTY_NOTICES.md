# Third-party notices

The 27 stable skills from
[mattpocock/skills](https://github.com/mattpocock/skills) (all of
`skills/engineering/` and `skills/productivity/`, matching its plugin
manifest) are plain-file copies in this directory, from commit
`61703f8f71d668e40369940cc95e0d758d02e67b` on `main`.

| Skill | Source path |
| --- | --- |
| `ask-matt` | `skills/engineering/ask-matt` |
| `diagnosing-bugs` | `skills/engineering/diagnosing-bugs` |
| `grill-with-docs` | `skills/engineering/grill-with-docs` |
| `triage` | `skills/engineering/triage` |
| `improve-codebase-architecture` | `skills/engineering/improve-codebase-architecture` |
| `setup-matt-pocock-skills` | `skills/engineering/setup-matt-pocock-skills` |
| `tdd` | `skills/engineering/tdd` |
| `to-spec` | `skills/engineering/to-spec` |
| `to-tickets` | `skills/engineering/to-tickets` |
| `wayfinder` | `skills/engineering/wayfinder` |
| `implement` | `skills/engineering/implement` |
| `implement-spec` | `skills/engineering/implement-spec` |
| `prototype` | `skills/engineering/prototype` |
| `research` | `skills/engineering/research` |
| `domain-modeling` | `skills/engineering/domain-modeling` |
| `codebase-design` | `skills/engineering/codebase-design` |
| `code-review` | `skills/engineering/code-review` |
| `pr` | `skills/engineering/pr` |
| `retro` | `skills/engineering/retro` |
| `wizard` | `skills/engineering/wizard` |
| `grill-me` | `skills/productivity/grill-me` |
| `grilling` | `skills/productivity/grilling` |
| `handoff` | `skills/productivity/handoff` |
| `teach` | `skills/productivity/teach` |
| `to-questionnaire` | `skills/productivity/to-questionnaire` |
| `wait-what` | `skills/productivity/wait-what` |
| `writing-for-agents` | `skills/productivity/writing-for-agents` |

`pr/SKILL.md` has one repo-specific line added. The rest of each skill,
including companion files and each skill's upstream `agents/openai.yaml`,
is copied verbatim. `pr/CREDITS.md` attributes
that skill's Summary visuals to Dex Horthy (Humanlayer).

## MIT License

Copyright (c) 2026 Matt Pocock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Additional skills

| Skill | Source | Commit | License |
| --- | --- | --- | --- |
| `web-design-guidelines` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) `skills/web-design-guidelines` | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | MIT, stated in that repo's README. The repo has no LICENSE file at this commit. |
| `web-design-guidelines` rules | [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) `command.md`, pinned inside the skill | `434b7f91364665f2f733b310ec54809bf8f37937` | MIT. Full text in `web-design-guidelines/LICENSE`. |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills) `skills/frontend-design` | `e4bb5d960d87126ff3b3a8af1a104b7db67560ba` | Apache 2.0. Full text in `frontend-design/LICENSE.txt`. |
| `frontend-design-deslop` | [samber/cc-skills](https://github.com/samber/cc-skills) `skills/frontend-design-deslop` | `50a33836b20f690c668af557bd9ef9d07a8c7ef2` | MIT. Full text in `frontend-design-deslop/LICENSE`. |
| `awesome-bug-fix` | [khasky/awesome-agent-skills](https://github.com/khasky/awesome-agent-skills) `skills/awesome-bug-fix` | `994683b40803a74bbc7791f1cd6c8ae342a523ce` | MIT. Full text in `awesome-bug-fix/LICENSE`. |
| `awesome-security-audit` | [khasky/awesome-agent-skills](https://github.com/khasky/awesome-agent-skills) `skills/awesome-security-audit` | `994683b40803a74bbc7791f1cd6c8ae342a523ce` | MIT. Full text in `awesome-security-audit/LICENSE`. |
| `awesome-code-review` | [khasky/awesome-agent-skills](https://github.com/khasky/awesome-agent-skills) `skills/awesome-code-review` | `994683b40803a74bbc7791f1cd6c8ae342a523ce` | MIT. Full text in `awesome-code-review/LICENSE`. |
| `web-perf` | [cloudflare/skills](https://github.com/cloudflare/skills) `skills/web-perf` | `ff191de7d903788eceaf516a514ae7d3b56b924a` | Apache 2.0. Full text in `web-perf/LICENSE`. |
| `google-sheets-workflow-automation` | [Photon101/google-apps-script-automation-starter](https://github.com/Photon101/google-apps-script-automation-starter) root `SKILL.md` | `e30c6dec8e21c6779637b49d13ed8fae0cfae44a` | MIT. Full text in `google-sheets-workflow-automation/LICENSE`. |

Each skill is copied into this directory and into the matching Cursor skills directory. Copied files are `SKILL.md`, that skill's `references/` (and `LICENSE.txt` when it already lived in the skill), plus the upstream LICENSE text. `evals/` directories were not copied. The Google Sheets skill is the upstream root `SKILL.md` only; `src/`, `apps-script/`, and `test/` from that starter repo were not copied. `agents/openai.yaml` in each new skill is local, matching the other skills in this repo, and is not part of the upstream skill.

`frontend-design-deslop` keeps its upstream text except the description, which is narrowed so the skill triggers for theming, color tokens, palettes, and light/dark mode, and not for any other frontend change:

```yaml
description: "Theming, color tokens, palettes, and light/dark mode. Use only for that work, not for any other frontend change."
```

None of these skills instruct an agent to merge, push to main, or rewrite history, so no instruction line was removed.

### MIT License — vercel-labs/web-interface-guidelines

The same text is stored at `web-design-guidelines/LICENSE`.

MIT License

Copyright (c) 2025 Vercel Labs

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### MIT License — samber/cc-skills

Copyright holder: Samuel Berthe. The same text is stored at `frontend-design-deslop/LICENSE`.

MIT License

Copyright (c) 2026 Samuel Berthe

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### MIT License — khasky/awesome-agent-skills

The same text is stored at `awesome-bug-fix/LICENSE`, `awesome-security-audit/LICENSE`, and `awesome-code-review/LICENSE`.

MIT License

Copyright (c) 2026 Khasky

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### MIT License — Photon101/google-apps-script-automation-starter

The same text is stored at `google-sheets-workflow-automation/LICENSE`.

MIT License

Copyright (c) 2026 Photon101

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## glassmorphism

- Source: https://github.com/iart-ai/web-animation-skills
- Path: `skills/glassmorphism`
- Commit: `ed3a045192679b24d32090ee7a983871311ababd`
- License: MIT
- Copyright (c) 2026 iart.ai

Folder copied verbatim, except: the upstream `README.md` was an empty file and is not included, and `agents/openai.yaml` is local (not from upstream). `SKILL.md` mentions helper scripts in the upstream repo's `scripts/` folder (`seek-shot.sh`, `contact-sheet.sh`); those were not copied, so use plain Playwright screenshots instead. No instruction line was removed, and nothing in the skill tells an agent to merge, push to `main`, or rewrite history.

### MIT License

Copyright (c) 2026 iart.ai

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
