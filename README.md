# AGENTS.md & DESIGN.md Linter

**Is your rules file still doing anything?** Paste an `AGENTS.md` or a `DESIGN.md`, get a score
out of 100, and the lines to change. Free, no account, and the file never leaves the browser.

Live: **https://dgd03146.github.io/agents-md-checker/**

```
┌ Rules files ──────────────────────────────────────────────────────────────────┐
│  [ AGENTS.md  12 checks ] [ DESIGN.md  10 checks ]                             │
│                                                                                │
│  [ paste DESIGN.md ]                                    37 / 100   DRIFTING   │
│                                                                                │
│  01 PASS  Values, not just prose                12pt   49 token values        │
│  03 FAIL  Token references resolve              14pt   {colors.on-tertiary}    │
│  ...                                                                           │
└────────────────────────────────────────────────────────────────────────────────┘
```

## Why this exists

Rules files rot quietly. `AGENTS.md` starts as three good rules and becomes 400 lines nobody
reads; a hook points at a file renamed in June. `DESIGN.md` is younger and rots faster: a token
gets renamed, three components still point at the old path, and the agent quietly invents a
color. Nothing fails. An agent that ignores the rules answers exactly like one that follows them.

A linter cannot fix that, but it can tell you which part of the text is unfollowable, before you
spend another week wondering why the agent "doesn't listen".

## Tab 1: AGENTS.md, 12 checks

| # | Check | pt | Fails when |
| --- | --- | --- | --- |
| 01 | Readable section structure | 8 | fewer than 3 headings an agent could cite |
| 02 | Context budget | 9 | under 25 or over 320 non-empty lines |
| 03 | Verification commands you can run | 11 | no fenced lint / typecheck / test command |
| 04 | Evidence and reporting format | 8 | nothing says what to show before "done" |
| 05 | Forbidden actions, named | 10 | no sentence forbids force-push, bulk delete, deploy… |
| 06 | Secrets and environment handling | 7 | nothing about `.env` or value leakage |
| 07 | One source of truth | 7 | no owner file; or rules only in a vendor directory |
| 08 | Testable invariants | 10 | bullets carry no path, command, or threshold |
| 09 | Hedging without a test | 7 | four or more "be careful" / "as needed" |
| 10 | Procedures kept out of the rule file | 6 | numbered procedures inline, thin skill descriptions |
| 11 | Something notices when it rots | 8 | no CI, changelog, owner, or harness lint |
| 12 | Commit and handoff conventions | 9 | no commit convention or handoff shape |

## Tab 2: DESIGN.md, 10 checks

The DESIGN.md tab reads front matter and `yaml` blocks, flattens nested token groups, and checks
the file against the parts of the published spec that need no dependency.

| # | Check | pt | Fails when |
| --- | --- | --- | --- |
| 01 | Values, not just prose | 12 | no YAML tokens, or fewer than six values |
| 02 | Prose that explains each token group | 8 | a token group has no `##` section saying when to use it |
| 03 | Token references resolve | 14 | a `{colors.x}` / `{rounded.y}` names nothing |
| 04 | Component contrast | 12 | a `backgroundColor` / `textColor` pair is under WCAG AA 4.5:1 |
| 05 | Components defined from tokens | 12 | no components block, or properties outside the spec |
| 06 | Sections in spec order | 8 | sections out of canonical order, or fewer than three |
| 07 | Adjectives are not rules | 8 | three or more "clean, modern, beautiful" sentences with no value |
| 08 | A command proves it still holds | 6 | nothing names `design.md lint` or an equivalent check |
| 09 | AGENTS.md points here | 10 | AGENTS.md never mentions DESIGN.md (N/A if not pasted) |
| 10 | Spec keys and required tokens | 10 | typo'd top-level keys, no primary, colors without typography |

Weights total 100 per tab. A check that does not apply is marked N/A and excluded from the
denominator. The tab is a pre-check: `npx @google/design.md lint DESIGN.md` remains the official
gate, and the page says so.

## Run it locally

No build step:

```bash
git clone https://github.com/dgd03146/agents-md-checker.git
cd agents-md-checker
python3 -m http.server 8000
# open http://127.0.0.1:8000/
```

The checker is two files: `assets/checker.js` (context builders, both check sets, scoring,
rendering, tabs) and `assets/style.css`. `index.html` is static markup plus the JSON-LD.

Deep links: `?sample=production` opens the AGENTS.md sample, `?tab=design&design=spec` opens the
DESIGN.md tab with a file that scores 100.

## Structure

```
index.html            markup, tabs, meta/OG/Twitter, JSON-LD (SoftwareApplication + FAQPage)
assets/checker.js     all logic: 12 AGENTS checks, 10 DESIGN checks, YAML reader, WCAG contrast
assets/style.css      editorial monochrome, dark and light
og.png                1200×630 social card
robots.txt            allows AI crawlers explicitly
sitemap.xml
llms.txt              machine-readable summary for AI answer engines
```

## Related

The AGENTS.md checks are distilled from
**[The Production AI Agent Harness Kit](https://ibory1220.gumroad.com/l/agent-harness-kit)**:
`AGENTS.md` as the single source of truth, four rules with reasons, three hooks, `rules-lint` in
CI, and (Pro) a Next.js 15 starter. Lite $19 · [Pro $39](https://ibory1220.gumroad.com/l/agent-harness-kit-pro).

## Licence

MIT for this tool (see `LICENSE`). The Harness Kit itself is not MIT and is not included here.
