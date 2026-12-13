# AGENTS.md Linter

**Is your AGENTS.md still doing anything?** Paste it, get a score out of 100 across 12 checks, and
the lines to change. Free, no account, and the file never leaves the browser.

Live: **https://dgd03146.github.io/agents-md-checker/**

```
┌ AGENTS.md Linter ──────────────────────────────── free · runs in your browser ┐
│                                                                                │
│  [ paste AGENTS.md ]                                    37 / 100   DRIFTING   │
│                                                                                │
│  01 PASS  Readable section structure            8pt                            │
│  02 WARN  Context budget                        9pt   268 non-empty lines      │
│  03 FAIL  Verification commands you can run    11pt   no fenced command        │
│  ...                                                                           │
└────────────────────────────────────────────────────────────────────────────────┘
```

## Why this exists

Agent rules files rot quietly. `AGENTS.md` starts as three good rules and becomes 400 lines
nobody reads; a skill folder loses its description so no agent routes to it; a hook points at a
file renamed in June. Nothing fails — an agent that ignores the rules answers exactly like one
that follows them.

A linter cannot fix that, but it can tell you which part of the text is unfollowable, before you
spend another week wondering why the agent "doesn't listen".

## The 12 checks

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

Weights total 100. A check that does not apply is marked N/A and excluded from the denominator.

## Run it locally

No build step:

```bash
git clone https://github.com/dgd03146/agents-md-checker.git
cd agents-md-checker
python3 -m http.server 8000
# open http://127.0.0.1:8000/
```

The checker is two files: `assets/checker.js` (context builder, 12 checks, scoring, rendering)
and `assets/style.css`. `index.html` is static markup plus the JSON-LD.

## Structure

```
index.html            markup, meta/OG/Twitter, JSON-LD (SoftwareApplication + FAQPage)
assets/checker.js     all logic — no dependencies, no network
assets/style.css      editorial monochrome, dark and light
og.png                1200×630 social card
robots.txt            allows AI crawlers explicitly
sitemap.xml
llms.txt              machine-readable summary for AI answer engines
```

## Related

The checks are distilled from **[The Production AI Agent Harness Kit](https://ibory1220.gumroad.com/l/agent-harness-kit)** —
`AGENTS.md` as the single source of truth, four rules with reasons, three hooks, `rules-lint` in
CI, and (Pro) a Next.js 15 starter. Lite $19 · [Pro $39](https://ibory1220.gumroad.com/l/agent-harness-kit-pro).

## Licence

MIT for this tool (see `LICENSE`). The Harness Kit itself is not MIT and is not included here.
