/* ==========================================================================
   AGENTS.md Linter — 12 checks, all local.
   No network calls. Nothing typed here leaves the page.
   ========================================================================== */

(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------------------------------------------------------------- context */

  const MODAL = /\b(must|shall|never|always|only|required?|do not|don't|no)\b|반드시|금지|하지\s*마|않|必ず|しない|禁止/i;

  function buildContext(raw) {
    const text = String(raw || '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);

    const codeBlocks = [];
    let buf = null;
    let lang = '';
    for (const line of lines) {
      if (/^\s*```/.test(line)) {
        if (buf) {
          codeBlocks.push({ lang, body: buf.join('\n') });
          buf = null;
        } else {
          buf = [];
          lang = (line.trim().match(/^```(\S*)/) || [])[1] || '';
        }
      } else if (buf) {
        buf.push(line);
      }
    }
    if (buf) codeBlocks.push({ lang, body: buf.join('\n') });

    const codeText = codeBlocks.map((b) => b.body).join('\n');
    const headings = lines.filter((l) => /^#{1,3}\s+\S/.test(l));
    const bullets = lines
      .map((l) => l.trim())
      .filter((l) => /^([-*+]|\d+[.)])\s+\S/.test(l) && !/^\s*```/.test(l));

    return {
      text,
      lines,
      nonEmpty,
      codeBlocks,
      codeText,
      headings,
      bullets,
      chars: text.length,
      tokens: Math.max(1, Math.round(text.length / 4)),
      words: (text.match(/[\p{L}\p{N}_'-]+/gu) || []).length,
    };
  }

  const sentenceSplit = (text) => text.split(/(?<=[.。!?！？])\s+|\n+/).filter(Boolean);

  const firstMatches = (text, re, max = 3) => {
    const out = [];
    const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m;
    while ((m = rx.exec(text)) && out.length < max) {
      const s = (m[1] || m[0]).replace(/\s+/g, ' ').trim();
      if (!out.includes(s)) out.push(s);
    }
    return out;
  };

  const clip = (s, n = 120) => {
    let out = String(s).replace(/\s+/g, ' ').trim();
    if (out.length > n) out = out.slice(0, n - 1).trimEnd() + '…';
    return out.replace(/`/g, '');
  };

  const quote = (s) => `\u201C${clip(s)}\u201D`;

  /* ----------------------------------------------------------------- checks */

  const CHECKS = [
    {
      id: 'structure',
      no: '01',
      title: 'Readable section structure',
      weight: 8,
      run(c) {
        const h1 = c.headings.filter((l) => /^#\s/.test(l)).length;
        const h2 = c.headings.filter((l) => /^##\s/.test(l)).length;
        const names = c.headings.map((l) => l.replace(/^#+\s*/, '')).slice(0, 4);
        const evidence = `${c.headings.length} headings (${h2} H2)${names.length ? ' — ' + names.join(' · ') : ''}`;
        if (c.headings.length >= 5 && h2 >= 3) return { status: 'pass', evidence };
        if (c.headings.length >= 3) {
          return {
            status: 'warn',
            evidence,
            fix: 'Three to four sections is a document, not a contract. Split rules, verification, and boundaries into their own H2 sections so an agent can cite one.',
          };
        }
        return {
          status: 'fail',
          evidence: c.headings.length ? evidence : 'no markdown headings at all',
          fix: 'Add H2 sections for <b>rules</b>, <b>verification</b>, and <b>boundaries</b>. An agent that cannot cite a section cannot follow it.',
        };
      },
    },
    {
      id: 'size',
      no: '02',
      title: 'Context budget',
      weight: 9,
      run(c) {
        const n = c.nonEmpty.length;
        const evidence = `${n} non-empty lines · ~${c.tokens.toLocaleString('en-US')} tokens · ${c.words.toLocaleString('en-US')} words`;
        const perTurn = ((c.tokens / 200000) * 100).toFixed(2);
        if (n < 25) {
          return {
            status: 'fail',
            evidence,
            fix: 'Under 25 lines is a wish, not a harness. Nothing here says how to verify work or what not to touch.',
          };
        }
        if (n <= 200) return { status: 'pass', evidence: `${evidence} (${perTurn}% of a 200k window)` };
        if (n <= 320) {
          return {
            status: 'warn',
            evidence: `${evidence} (${perTurn}% of a 200k window)`,
            fix: 'Past 200 lines attention thins before the file ends. Move procedures into <code>skills/</code> and keep the root file to rules an agent must never miss.',
          };
        }
        return {
          status: 'fail',
          evidence: `${evidence} (${perTurn}% of a 200k window)`,
          fix: 'This file is past the length where anyone reads it, agents included. Keep invariants here; move every procedure into a skill and delete the rest.',
        };
      },
    },
    {
      id: 'commands',
      no: '03',
      title: 'Verification commands you can run',
      weight: 11,
      run(c) {
        const GATE = /\b(test|lint|typecheck|type-check|check|build|verify|fmt|format)\b/i;
        const CMD =
          /^[ \t]*(?:[-*+][ \t]+|\d+[.)][ \t]+)?(?:`|\$ |>\s*)?(npm|pnpm|yarn|bun|npx|node|deno|python3?|pytest|uv|poetry|ruff|mypy|cargo|go|make|just|task|gradle|\.\/gradlew|mvn|\.\/mvnw|dotnet|php|composer|bundle|rspec|rails|mix|swift|xcodebuild|turbo)\b[^\n]*/gm;
        const found = new Set();
        for (const m of c.text.matchAll(CMD)) {
          const cmd = m[0]
            .replace(/^[-*+]\s+/, '')
            .replace(/^\d+[.)]\s+/, '')
            .replace(/`/g, '')
            .trim();
          if (GATE.test(cmd) && !/^(node|python3?)\s*$/.test(cmd)) found.add(cmd);
        }
        const list = [...found].slice(0, 3);
        const evidence = found.size
          ? `${found.size} gate command${found.size > 1 ? 's' : ''} — ${list.map((s) => clip(s, 46)).join(' · ')}`
          : c.codeBlocks.length
            ? 'code blocks present, none contain a test/lint/build command'
            : 'no test, lint, or build command anywhere';

        if (found.size >= 2) return { status: 'pass', evidence };
        if (found.size === 1) {
          return {
            status: 'warn',
            evidence,
            fix: 'One command is a start. Give the exact order (lint → typecheck → test) and the flag that makes it non-interactive, e.g. <code>npm run test -- --run</code>.',
          };
        }
        const talks = /\b(run|execute)\b[^.\n]{0,20}\b(tests?|linter|build)\b|테스트|テスト/i.test(c.text);
        return {
          status: 'fail',
          evidence: talks ? `${evidence} — the prose mentions tests, but never shows the command` : evidence,
          fix: 'Put the three commands an agent must run before saying "done" in one fenced block, in order, with fixed flags. Anything vaguer gets skipped.',
        };
      },
    },
    {
      id: 'evidence',
      no: '04',
      title: 'Evidence and reporting format',
      weight: 8,
      run(c) {
        const signals = [
          ['what ran', /\b(what|i|you) (ran|executed)\b|実行した|실행한/i],
          ['unverified', /\b(unverified|not verified|not yet verified)\b|未検証|미검증/i],
          ['pass/fail', /\b(pass(ed)?\s*\/\s*fail(ed)?|passed|failing|fails?)\b/i],
          ['evidence', /\b(evidence|proof|screenshot|exit code|status code|response body)\b|証拠|증거/i],
          ['report format', /\breport\b[^.\n]{0,24}\b(format|as follows|with)\b|報告|보고/i],
        ];
        const hits = signals.filter(([, re]) => re.test(c.text)).map(([k]) => k);
        const evidence = hits.length
          ? `signals: ${hits.join(' · ')}`
          : 'no instruction on what an agent must show before claiming success';
        if (hits.length >= 2) return { status: 'pass', evidence };
        if (hits.length === 1) {
          return {
            status: 'warn',
            evidence,
            fix: 'Require the shape of the answer: <b>what ran · passed/failed · what is still unverified</b>. Prose without a fixed format drifts into confident summaries.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Require the shape of the answer: <b>what ran · passed/failed · what is still unverified</b>. Today an agent can say "done" with nothing behind it.',
        };
      },
    },
    {
      id: 'boundaries',
      no: '05',
      title: 'Forbidden actions, named',
      weight: 10,
      run(c) {
        const DESTRUCTIVE = [
          ['force-push', /force[-\s]?push|push\s+(?:--force|-f)\b/i],
          ['history rewrite', /reset\s+--hard|filter-branch|rebase\s+--root/i],
          ['bulk delete', /\brm\s+-rf?\b|find\b[^\n]{0,30}-delete/i],
          ['schema drop', /drop\s+(table|database|schema)|truncate\s+table/i],
          ['package publish', /npm\s+publish|publish\s+(a|the)\s+(package|release)/i],
          ['deploy to prod', /deploy\s+to\s+(prod|production)|auto[-\s]?deploy/i],
          ['merge to trunk', /merge\s+(into|to)\s+(main|master)|push\s+to\s+(main|master)/i],
          ['secrets exposure', /(commit|paste|log|print|echo)[^.\n]{0,30}(secret|api[-\s]?key|token|password|\.env)/i],
        ];
        const NEG =
          /\b(never|do not|don't|must not|should not|forbid(?:den)?|prohibit(?:ed)?|without (?:asking|approval|permission|instruction)|ask first|requires? approval)\b|금지|하지\s*마|하지\s*않|안\s*됩니다|禁止|しない|出さない/i;

        const sentences = sentenceSplit(c.text);
        const hit = new Map();
        for (const s of sentences) {
          if (!NEG.test(s)) continue;
          for (const [name, re] of DESTRUCTIVE) {
            if (re.test(s) && !hit.has(name)) hit.set(name, s);
          }
        }
        const names = [...hit.keys()];
        const evidence = names.length
          ? `${names.length} named prohibitions — ${names.join(' · ')}`
          : 'no sentence both names a destructive action and forbids it';

        if (names.length >= 3) return { status: 'pass', evidence };
        if (names.length >= 1) {
          return {
            status: 'warn',
            evidence: `${evidence} — ${quote(names.map((n) => hit.get(n))[0])}`,
            fix: 'Cover the three that actually cost a day: <b>force-push</b>, <b>bulk delete / schema drop</b>, and <b>deploy or publish without an explicit instruction</b>.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Without a named list, "be careful" is the only guard. Write the actions an agent may <b>never</b> take on its own, using the words it will see in a command.',
        };
      },
    },
    {
      id: 'secrets',
      no: '06',
      title: 'Secrets and environment handling',
      weight: 7,
      run(c) {
        const env = /\.env(\.local|\.example|\.\*)?\b|environment variable|env var|환경\s*변수|環境変数/i.test(c.text);
        const rule =
          /\b(never|don't|do not|no)\b[^.\n]{0,48}(secret|key|token|password|credential|\.env|env\s*file)|dummy|placeholder|redact|example values?|금지|하지\s*마|しない/i.test(
            c.text
          );
        const evidence = [
          env ? '.env / env-variable handling mentioned' : 'nothing about .env or env variables',
          rule ? 'a rule about not exposing values' : 'no rule about values leaking',
        ].join(' · ');
        if (env && rule) return { status: 'pass', evidence };
        if (env || rule) {
          return {
            status: 'warn',
            evidence,
            fix
              : 'Say where values live (<code>.env.local</code>), what ships (<code>.env.example</code> with dummies), and that secrets never enter code, logs, or commits.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'An agent with no secret rule will paste a key into a test fixture the first time it helps. Name the files and the prohibition.',
        };
      },
    },
    {
      id: 'ssot',
      no: '07',
      title: 'One source of truth',
      weight: 7,
      run(c) {
        const importSignal = /@AGENTS\.md|imports?\s+(this|the)\s+file|import\s+['"]?@?AGENTS/i.test(c.text);
        const ssot = /single source of truth|\bSSOT\b|one source of truth|정본|단일\s*소스|単一の情報源|正本/i.test(c.text);
        const dup = /\b(do not|don't|never)\b[^.\n]{0,25}duplicat|duplicated rules|no duplication/i.test(c.text);
        const toolLocked =
          /\.cursorrules|\.windsurfrules|\.cursor\/rules|\.github\/copilot-instructions|copilot-instructions\.md/i.test(c.text) &&
          !/AGENTS\.md/i.test(c.text);
        const n = [importSignal, ssot, dup].filter(Boolean).length;
        const evidence = [
          importSignal ? 'import of AGENTS.md from the tool file' : null,
          ssot ? 'single-source claim' : null,
          dup ? 'no-duplication rule' : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'no statement about where the rules live';

        if (toolLocked) {
          return {
            status: 'warn',
            evidence: 'rules appear to live in a tool-specific directory',
            fix: 'Rules in <code>.cursor/rules</code> or <code>.windsurfrules</code> die when the tool is renamed. Keep <code>AGENTS.md</code> as the file and let each tool import it.',
          };
        }
        if (n >= 2) return { status: 'pass', evidence };
        if (n === 1) {
          return {
            status: 'warn',
            evidence,
            fix: 'Say it explicitly and once: <code>AGENTS.md</code> is the source, <code>CLAUDE.md</code> only imports it. Two copies of a rule disagree within a month.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Decide which file owns the rules and have every other file import it. Duplicated rules are how a harness starts to rot quietly.',
        };
      },
    },
    {
      id: 'invariants',
      no: '08',
      title: 'Testable invariants',
      weight: 10,
      run(c) {
        const CONCRETE =
          /(?:^|\s)(?:[\w.@-]+\/)+[\w.@-]+|\b[\w-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|rb|java|kt|swift|md|json|ya?ml|sh|sql|css|html)\b|`[^`\n]{2,}`|\b\d{1,3}\s?(?:ms|s|%|px|개|건)\b/i;
        const concrete = c.bullets.filter((b) => MODAL.test(b) && CONCRETE.test(b));
        const total = c.bullets.length;
        const evidence = `${concrete.length} of ${total} bullets state a rule with a path, command, or threshold`;
        const sample = concrete[0] ? ` — ${quote(concrete[0])}` : '';

        if (concrete.length >= 3) {
          if (total > 25) {
            return {
              status: 'warn',
              evidence: `${evidence}${sample} · ${total} bullets total`,
              fix: 'The specific ones are good; the other bullets dilute them. Cut toward three to seven invariants — enforced beats aspirational.',
            };
          }
          return { status: 'pass', evidence: evidence + sample };
        }
        if (concrete.length >= 1) {
          return {
            status: 'warn',
            evidence: evidence + sample,
            fix: 'Turn the rest into statements with a noun an agent can find: a path, a command, or a number. "Write clean code" cannot be checked.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Nothing here can be checked by a human in ten seconds. Pick three invariants, name the file or command each one touches, and delete the rest.',
        };
      },
    },
    {
      id: 'vague',
      no: '09',
      title: 'Hedging without a test',
      weight: 7,
      run(c) {
        const HEDGE =
          /\b(be careful|as needed|as necessary|if possible|when appropriate|where appropriate|where relevant|try to|generally|reasonable|sensible|appropriately?|common sense|keep in mind|be mindful|make sure it looks)\b|적절히|가급적|웬만하면|가능하면|필요에\s*따라|なるべく|できれば|適宜|必要に応じて|気をつけ/gi;
        const hits = firstMatches(c.text, HEDGE, 3);
        const all = c.text.match(HEDGE) || [];
        const n = all.length;
        const evidence = n ? `${n} hedge${n > 1 ? 's' : ''} — ${hits.map(quote).join(' · ')}` : 'no hedge phrases found';
        if (n <= 1) return { status: 'pass', evidence };
        if (n <= 3) {
          return {
            status: 'warn',
            evidence,
            fix: 'Each hedge is a decision handed back to the agent. Replace it with the condition that decides the case.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Hedges are the fastest way to a file nobody follows: they read like rules and check nothing. Rewrite each as an if/then or delete it.',
        };
      },
    },
    {
      id: 'sprawl',
      no: '10',
      title: 'Procedures kept out of the rule file',
      weight: 6,
      run(c) {
        const mentionsSkills = /skills?\/|SKILL\.md/i.test(c.text);
        const inlineSteps = (c.text.match(/^\s*\d+[.)]\s+\S/gm) || []).length;
        const longBlocks = c.codeBlocks.filter((b) => b.body.split('\n').length >= 12).length;

        if (!mentionsSkills && inlineSteps === 0) {
          return { status: 'skip', evidence: 'no skills folder and no numbered procedures — the file stays a rule file' };
        }
        const descs = [...c.text.matchAll(/description:\s*(.+)/gi)].map((m) => m[1].trim());
        const short = descs.filter((d) => d.replace(/^["']|["']$/g, '').length < 40);

        if (mentionsSkills && descs.length && short.length === 0) {
          return {
            status: 'pass',
            evidence: `${descs.length} skill description${descs.length > 1 ? 's' : ''}, all 40+ chars (long enough to route on)`,
          };
        }
        if (mentionsSkills && descs.length && short.length) {
          return {
            status: 'warn',
            evidence: `${short.length} of ${descs.length} skill descriptions under 40 chars — ${quote(short[0])}`,
            fix: 'The description is the routing key. If it is shorter than 40 characters, no agent will pick that skill on its own.',
          };
        }
        if (mentionsSkills) {
          return {
            status: 'warn',
            evidence: 'skills mentioned, but no frontmatter description found',
            fix: 'Give every skill a <code>name</code> and a <code>description</code> of 40+ characters that says when to load it. Without that, nothing routes.',
          };
        }
        return {
          status: 'warn',
          evidence: `${inlineSteps} numbered step${inlineSteps > 1 ? 's' : ''}${longBlocks ? `, ${longBlocks} code block${longBlocks > 1 ? 's' : ''} over 12 lines` : ''} inside the rule file`,
          fix: 'Procedures belong in a skill the agent loads on demand. Steps in the rule file are paid for on every turn, used on almost none.',
        };
      },
    },
    {
      id: 'maintenance',
      no: '11',
      title: 'Something notices when it rots',
      weight: 8,
      run(c) {
        const signals = [
          ['CI workflow', /github actions|\bci\b|workflow|pipeline/i],
          ['changelog', /changelog|release notes|변경\s*이력|変更履歴/i],
          ['owner / review date', /last (updated|reviewed)|reviewed on|owner:|maintainer|updated:\s*\d{4}|갱신|최신|更新日/i],
          ['harness lint', /rules-lint|lint[-\s]the[-\s](harness|rules)|validate (the )?(rules|skills|hooks)/i],
        ].filter(([, re]) => re.test(c.text));
        const evidence = signals.length
          ? `signals: ${signals.map(([k]) => k).join(' · ')}`
          : 'nothing runs or checks this file after it is written';
        if (signals.length >= 2) return { status: 'pass', evidence };
        if (signals.length === 1) {
          return {
            status: 'warn',
            evidence,
            fix: 'One mechanism is thin. Add a check that fails the build when a section disappears or a hook path goes stale — that is the only kind of maintenance that survives.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Nothing reads this file after today. Either put a lint for it in CI, or it will be stale in three months and nobody will notice.',
        };
      },
    },
    {
      id: 'handoff',
      no: '12',
      title: 'Commit and handoff conventions',
      weight: 9,
      run(c) {
        const commit = /conventional commits|commit message|commit convention|one (change|decision) per commit|커밋\s*(규약|메시지)|コミット/i.test(
          c.text
        );
        const pr = /\bpull request\b|\bPR\b|review (diff|checklist)|리뷰|レビュー/i.test(c.text);
        const handoff = /\bhandoff\b|session state|session-start|resume (from|where)|이어받|인수인계|引き継ぎ/i.test(c.text);
        const evidence = [
          commit ? 'commit convention' : null,
          pr ? 'pull-request / review rule' : null,
          handoff ? 'handoff rule' : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'no convention for commits, review, or handoff';

        if (commit && (pr || handoff)) return { status: 'pass', evidence };
        if (commit || pr || handoff) {
          return {
            status: 'warn',
            evidence,
            fix: 'Long sessions end mid-task. Add both: one decision per commit, and a handoff file with state, what was verified, and the next command.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Write the handoff shape once: current state, what is verified, what is not, next command. The next agent reads it before touching code.',
        };
      },
    },
  ];

  /* --------------------------------------------------------------- scoring */

  const BANDS = [
    { min: 90, label: 'Sealed', verdict: 'This file would survive a quarter of refactors. Put the check in CI and stop worrying about it.' },
    { min: 75, label: 'Solid', verdict: 'An agent can work from this. What is missing is the part that notices when it stops being true.' },
    { min: 50, label: 'Half-tight', verdict: 'Useful rules, unenforced. Two or three fixes below would change how the agent behaves today.' },
    { min: 25, label: 'Drifting', verdict: 'It reads like a harness and behaves like a wish list. Start with the heaviest failures.' },
    { min: 0, label: 'Decorative', verdict: 'Almost nothing here can be followed or checked. That is why the agent ignores it.' },
  ];

  const VALUE = { pass: 1, warn: 0.5, fail: 0, skip: null };

  function evaluate(raw) {
    const ctx = buildContext(raw);
    if (!ctx.text.trim()) return null;

    const results = CHECKS.map((check) => {
      let res;
      try {
        res = check.run(ctx);
      } catch (err) {
        res = { status: 'skip', evidence: 'check could not run on this input' };
      }
      return { ...check, ...res, value: VALUE[res.status] };
    });

    const applicable = results.filter((r) => r.value !== null);
    const totalWeight = applicable.reduce((s, r) => s + r.weight, 0);
    const earned = applicable.reduce((s, r) => s + r.weight * r.value, 0);
    const score = Math.round((earned / totalWeight) * 100);

    const tally = {
      pass: results.filter((r) => r.status === 'pass').length,
      warn: results.filter((r) => r.status === 'warn').length,
      fail: results.filter((r) => r.status === 'fail').length,
      skip: results.filter((r) => r.status === 'skip').length,
    };

    const band = BANDS.find((b) => score >= b.min);

    const fixFirst = results
      .filter((r) => r.status === 'fail' || r.status === 'warn')
      .sort((a, b) => b.weight * (1 - b.value) - a.weight * (1 - a.value))
      .slice(0, 3);

    return { ctx, results, score, tally, band, fixFirst };
  }

  /* ---------------------------------------------------------------- render */

  const MARK = { pass: 'PASS', warn: 'WARN', fail: 'FAIL', skip: 'SKIP' };

  function render(result) {
    const root = $('#result');
    if (!result) {
      root.hidden = true;
      return;
    }

    const { ctx, results, score, tally, band, fixFirst } = result;

    $('#scoreNum').innerHTML = `${score}<sup>/100</sup>`;
    $('#scoreBand').textContent = band.label;
    $('#scoreVerdict').textContent = band.verdict;
    $('#tally').innerHTML = [
      `<span class="is-pass">pass <b>${tally.pass}</b></span>`,
      `<span class="is-warn">warn <b>${tally.warn}</b></span>`,
      `<span class="is-fail">fail <b>${tally.fail}</b></span>`,
      tally.skip ? `<span>n/a <b>${tally.skip}</b></span>` : '',
    ].join('');

    $('#metrics').innerHTML = [
      ['lines (non-empty)', ctx.nonEmpty.length.toLocaleString('en-US')],
      ['words', ctx.words.toLocaleString('en-US')],
      ['estimated tokens', '~' + ctx.tokens.toLocaleString('en-US')],
      ['fenced blocks', String(ctx.codeBlocks.length)],
      ['bullets', String(ctx.bullets.length)],
    ]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('');

    const hint = $('#importHint');
    const isPointerFile =
      ctx.nonEmpty.length < 25 && /@AGENTS\.md|AGENTS\.md/i.test(ctx.text) && /(import|reads?|points?)/i.test(ctx.text);
    if (hint) {
      hint.hidden = !isPointerFile;
      if (isPointerFile) {
        hint.innerHTML =
          'This looks like a <b>pointer file</b> — it imports <code>AGENTS.md</code> instead of holding the rules. ' +
          'Score the file that owns them; a pointer file is supposed to be short. (Check 07 credited the import.)';
      }
    }

    const bar = $('#barFill');
    bar.style.width = '0%';
    requestAnimationFrame(() => {
      bar.style.width = score + '%';
    });

    $('#checks').innerHTML = results
      .map(
        (r) => `
      <li class="check check--${r.status}">
        <div class="check__mark">${MARK[r.status]}</div>
        <div class="check__body">
          <h3 class="check__title"><span>${r.no}</span> ${r.title}</h3>
          <p class="check__evidence">${escapeHtml(r.evidence)}</p>
          ${r.fix && r.status !== 'pass' ? `<p class="check__fix">${r.fix}</p>` : ''}
        </div>
        <div class="check__weight"><b>${r.weight}</b> pt</div>
      </li>`
      )
      .join('');

    const fixList = $('#fixFirst');
    if (fixFirst.length) {
      fixList.hidden = false;
      fixList.innerHTML = `
        <h3>Fix first</h3>
        <ol>${fixFirst
          .map((r) => `<li><b>${r.no} · ${r.title}</b><span> (${r.weight}pt)</span> — ${r.fix || r.evidence}</li>`)
          .join('')}</ol>`;
    } else {
      fixList.hidden = true;
    }

    root.hidden = false;
    window.__lastReport = { result };
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* --------------------------------------------------------------- actions */

  function runCheck(scroll) {
    const text = $('#input').value;
    const result = evaluate(text);
    if (!result) {
      $('#result').hidden = true;
      const note = $('#emptyNote');
      if (note) note.hidden = false;
      return;
    }
    const note = $('#emptyNote');
    if (note) note.hidden = true;
    render(result);
    if (scroll) $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function toMarkdown({ result }) {
    const { score, band, tally, ctx, results } = result;
    const lines = [
      '# AGENTS.md Linter report',
      '',
      `**${score}/100 — ${band.label}**`,
      `${ctx.nonEmpty.length} non-empty lines · ~${ctx.tokens} tokens · ${tally.pass} pass / ${tally.warn} warn / ${tally.fail} fail`,
      '',
    ];
    for (const r of results) {
      lines.push(`- [${MARK[r.status]}] ${r.no} ${r.title} (${r.weight}pt) — ${r.evidence}`);
    }
    lines.push('', 'Checked with the free AGENTS.md Linter (browser-only, nothing uploaded).');
    return lines.join('\n');
  }

  /* -------------------------------------------------------------- samples */

  const SAMPLES = {
    drifted: `# AGENTS.md

You are a helpful senior engineer. Always write clean, production-ready code and follow best practices.
Be careful with edge cases, and keep in mind that this is a fairly large monorepo.

## General guidelines

- Write meaningful variable names
- Try to keep functions small
- If possible, add comments for complex logic
- Follow the existing style of the codebase
- Be mindful of performance
- Don't over-engineer
- Use TypeScript everywhere
- Prefer functional components
- Make sure the UI looks good on mobile
- Use appropriate error handling
- Try to reuse existing components
- Keep the design consistent
- Generally avoid inline styles
- Be careful with breaking changes
- Use sensible naming for API routes
- Keep the bundle size reasonable
- Avoid unnecessary dependencies
- Prefer composition over inheritance
- Keep components under 200 lines if possible
- Add a comment when something is not obvious
- Think about the user experience
- Don't break the build
- Follow the team conventions
- Ask if something is unclear

## Frontend

We use React with a design system. Please make sure the components look right and behave correctly.
State should be managed sensibly, and data fetching should be done in a consistent way.

- Keep the component tree shallow where appropriate
- Use the design system tokens as needed
- Handle loading and error states appropriately
- Avoid layout shift if possible
- Prefer server components when it makes sense

## State management

Use the global store for shared state and local state otherwise. Try to avoid prop drilling,
but do not over-abstract. If the state gets complicated, consider a reducer.

## Styling

Use CSS modules or Tailwind depending on the folder. Keep the spacing consistent and pay attention
to the design language of the product. Do not hardcode colors.

## Accessibility

Accessibility matters. Use semantic HTML, label the inputs, and test with a keyboard where relevant.

- Add alt text to images
- Use appropriate ARIA attributes when needed
- Make sure focus states are visible
- Check the contrast ratio

## Backend

API routes live somewhere under the app directory. Validate input, return proper errors, and keep
the endpoints RESTful. Database queries should be efficient and well organised.

- Validate request bodies
- Return meaningful error messages
- Avoid N+1 queries
- Keep the handlers thin

## Data

Do not change the schema lightly. If a migration is needed, think it through, and coordinate with the
team. Production data must be handled with care.

## Performance

Keep an eye on performance. Profile before optimising, and avoid premature optimisation. If something
feels slow, investigate it.

## Security

Security is important. Never commit .env files. Use environment variables for configuration.
Validate user input and be careful with authorization checks.

## Testing

Write tests for new features. Make sure tests pass before opening a PR. If a test fails, fix it.
Unit tests are preferred; add integration tests where it makes sense.

- Test the happy path
- Test the edge cases
- Keep tests readable
- Do not test implementation details

## Documentation

Update the docs when appropriate. If the change is user-facing, consider a changelog entry.
Keep the README accurate.

## Pull requests

Keep PRs small, write a good description, and ask for a review. Do not merge your own work without
approval. Be responsive to feedback.

## Deployment

Ask before deploying. Follow the release process that the team uses. If something goes wrong,
roll back.
`,

    production: `# AGENTS.md — Agent Rules (SSOT)

> Single source of truth for how coding agents behave in this repository.
> \`CLAUDE.md\` imports this file; other agents read it directly. Do not duplicate rules below.

## 1. Prime directives

1. **Evidence before change.** Read the failing code, log, or test before editing. Name the file and line.
2. **Smallest correct change.** Fix the demonstrated problem before the architectural one.
3. **Verify, then claim.** "It works" requires the command you ran and its output.

## 2. Planning

- Do bounded work directly. Stop and plan when a task touches auth, payments, data deletion, or deployment.
- For those, write **Goal / Context / Constraints / Done when** before starting.

## 3. Verification

Run in this order and stop at the first failure:

\`\`\`bash
npm run lint
npm run typecheck
npm run test -- --run
\`\`\`

| Change | Extra evidence |
| --- | --- |
| UI | Screenshot of the rendered screen, not a build log |
| API route | Real request, status code, response body |

Report format: \`what ran · passed/failed · what is still unverified\`.

## 4. Boundaries

- **Never** force-push a shared branch, and never \`git reset --hard\` over uncommitted work.
- **Never** run \`rm -rf\` outside \`node_modules\` or \`.next\`.
- **Do not** run migrations that \`DROP TABLE\` or \`TRUNCATE\` without an explicit instruction for that step.
- **Do not** merge to main, deploy to production, or \`npm publish\` unless asked for that exact step.
- Never commit secrets: values live in \`.env.local\`, and \`.env.example\` holds dummies only.

## 5. Repository invariants

- TypeScript \`strict\` stays on; no \`any\` in \`src/\` without a \`// why:\` comment on the same line.
- \`src/lib/env.ts\` is the only place \`process.env\` is read in application code.
- Route handlers validate input with the schema in \`src/lib/schemas/\`.
- No \`console.log\` in committed code; use the logger in \`src/lib/log.ts\`.

## 6. Skills

\`skills/<name>/SKILL.md\` is a procedure, loaded only when its description matches the task.

\`\`\`yaml
name: release-check
description: Pre-release gate — runs rules-lint, prod build, env diff, and a health curl before tagging.
\`\`\`

## 7. Commits and handoffs

- One decision per commit; subject in the imperative mood, body explains why.
- Open a pull request for anything over one file; the review checklist is in \`skills/review-diff/SKILL.md\`.
- When a session outlives one sitting, write \`handoffs/YYYY-MM-DD-<slug>.md\` with state, what is verified, what is not, and the next command.

## 8. Maintenance

\`node tools/rules-lint.mjs\` runs in CI before \`npm ci\` and fails when a required section, a hook path, or a skill description goes stale. Changes are noted in \`CHANGELOG.md\`.
`,

    three: `# AGENTS.md

Be a helpful assistant.
Write good code.
Don't break anything.
`,
  };

  /* ----------------------------------------------------------------- wire */

  const input = $('#input');
  const counter = $('#counter');

  function updateCounter() {
    const text = input.value;
    const lines = text ? text.split('\n').length : 0;
    counter.textContent = `${lines} lines · ${text.length.toLocaleString('en-US')} chars`;
  }

  input.addEventListener('input', updateCounter);
  input.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      runCheck(true);
    }
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const start = input.selectionStart;
      const end = input.selectionEnd;
      input.setRangeText('  ', start, end, 'end');
    }
  });

  $('#checkBtn').addEventListener('click', () => runCheck(true));

  $$('[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-sample');
      input.value = SAMPLES[key] || '';
      updateCounter();
      runCheck(true);
    });
  });

  $('#copyBtn').addEventListener('click', async () => {
    if (!window.__lastReport) return;
    const md = toMarkdown(window.__lastReport);
    try {
      await navigator.clipboard.writeText(md);
      const btn = $('#copyBtn');
      const old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = old), 1600);
    } catch (err) {
      window.prompt('Copy the report:', md);
    }
  });

  $('#clearBtn').addEventListener('click', () => {
    input.value = '';
    updateCounter();
    $('#result').hidden = true;
    input.focus();
  });

  updateCounter();

  /* ============================================================== DESIGN.md
     A browser-side subset of the DESIGN.md spec plus the rules a design
     review keeps repeating. Same contract as the AGENTS tab: no network,
     no storage, no upload.
     ====================================================================== */

  const DESIGN_TOP_KEYS = [
    'version',
    'name',
    'description',
    'omitted',
    'colors',
    'typography',
    'rounded',
    'spacing',
    'motion',
    'components',
  ];

  // Spec section order. Aliases come from the published specification.
  const DESIGN_SECTIONS = [
    ['Overview', ['overview', 'brand & style', 'brand and style', 'brand']],
    ['Colors', ['colors', 'colours', 'color', 'colour', 'palette']],
    ['Typography', ['typography', 'type']],
    ['Layout', ['layout', 'layout & spacing', 'layout and spacing', 'spacing']],
    ['Elevation & Depth', ['elevation & depth', 'elevation and depth', 'elevation', 'depth']],
    ['Shapes', ['shapes', 'shape']],
    ['Motion & Micro-interaction', ['motion & micro-interaction', 'motion & micro-interactions', 'motion and micro-interaction', 'motion']],
    ['Voice & Content Strategy', ['voice & content strategy', 'voice and content strategy', 'voice']],
    ['Components', ['components', 'component']],
    ["Do's and Don'ts", ["do's and don'ts", 'dos and don’ts', "do's & don'ts", 'do and don’t']],
  ];

  const DESIGN_TOKENS = {
    colors: 'colors',
    typography: 'typography',
    rounded: 'rounded',
    spacing: 'spacing',
    motion: 'motion',
    components: 'components',
  };

  const COMPONENT_PROPS = [
    'backgroundColor',
    'textColor',
    'typography',
    'rounded',
    'padding',
    'size',
    'height',
    'width',
  ];

  const NAMED_COLORS = {
    white: '#ffffff',
    black: '#000000',
    red: '#ff0000',
    green: '#008000',
    blue: '#0000ff',
    gray: '#808080',
    grey: '#808080',
    silver: '#c0c0c0',
    transparent: 'rgba(0,0,0,0)',
  };

  function designScalar(raw) {
    const v = String(raw).trim();
    if (!v) return '';
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      return v.slice(1, -1);
    }
    if (v.startsWith('[') && v.endsWith(']')) {
      return v
        .slice(1, -1)
        .split(',')
        .map((s) => designScalar(s))
        .filter((s) => s !== '');
    }
    if (/^(true|false)$/i.test(v)) return /^true$/i.test(v);
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  }

  // Indentation-based YAML subset: maps, nested maps, scalar lists, flow arrays.
  function parseYamlLite(src) {
    const root = {};
    const stack = [{ indent: -1, node: root, holder: null, key: null }];
    const errors = [];

    for (const raw of String(src || '').split('\n')) {
      if (!raw.trim() || /^\s*#/.test(raw)) continue;
      const indent = raw.length - raw.trimStart().length;
      const line = raw.trim();

      while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();

      let frame = stack[stack.length - 1];
      let parent = frame.node;

      if (line.startsWith('-')) {
        if (!Array.isArray(parent)) {
          errors.push('list item outside a list: ' + clip(line, 32));
          continue;
        }
        parent.push(designScalar(line.replace(/^-\s*/, '')));
        continue;
      }

      const m = line.match(/^([^:#][^:]*):(.*)$/);
      if (!m) {
        errors.push('unreadable line: ' + clip(line, 32));
        continue;
      }

      // An empty value could be either a map or a list. Start as [] and flip.
      if (Array.isArray(parent)) {
        const obj = {};
        frame.holder[frame.key] = obj;
        frame.node = obj;
        parent = obj;
      }

      const key = m[1].trim();
      const rest = m[2].trim();
      if (rest === '') {
        const child = [];
        parent[key] = child;
        stack.push({ indent, node: child, holder: parent, key });
      } else {
        parent[key] = designScalar(rest);
      }
    }

    return { data: root, errors };
  }

  function designMerge(dst, src) {
    for (const [k, v] of Object.entries(src || {})) {
      const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
      if (plain(v) && plain(dst[k])) designMerge(dst[k], v);
      else dst[k] = v;
    }
    return dst;
  }

  function designFlatten(node, prefix, out) {
    const map = out || new Map();
    if (!node || typeof node !== 'object' || Array.isArray(node)) return map;
    for (const [k, v] of Object.entries(node)) {
      const path = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) designFlatten(v, path, map);
      else map.set(path, v);
    }
    return map;
  }

  function designGroups(tokens) {
    const out = {};
    for (const key of Object.keys(DESIGN_TOKENS)) {
      const obj = tokens[key];
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).length) continue;
      out[key] = obj;
    }
    return out;
  }

  function designCounts(tokens) {
    const counts = { colors: 0, typography: 0, components: 0, spacing: 0, rounded: 0, motion: 0 };
    const leaves = designFlatten(tokens);
    for (const path of leaves.keys()) {
      const [group] = path.split('.');
      if (group === 'colors') counts.colors += 1;
    }
    for (const key of ['typography', 'spacing', 'rounded', 'motion']) {
      const names = new Set();
      for (const path of leaves.keys()) {
        if (path.startsWith(key + '.')) names.add(path.split('.').slice(0, 2).join('.'));
      }
      counts[key] = names.size;
    }
    const comp = tokens.components;
    counts.components = comp && typeof comp === 'object' && !Array.isArray(comp) ? Object.keys(comp).length : 0;
    return counts;
  }

  function designContext(raw) {
    const text = String(raw || '').replace(/\r\n?/g, '\n');
    const base = buildContext(text);

    const fmMatch = text.match(/^\uFEFF?---\n([\s\S]*?)\n---(?:\n|$)/);
    const frontMatter = fmMatch ? fmMatch[1] : '';
    const yamlBlocks = base.codeBlocks.filter((b) => /^(ya?ml|design\.md)$/i.test(b.lang || '')).map((b) => b.body);

    const parsed = { data: {}, errors: [] };
    if (frontMatter) {
      const one = parseYamlLite(frontMatter);
      designMerge(parsed.data, one.data);
      parsed.errors.push(...one.errors);
    }
    for (const body of yamlBlocks) {
      const one = parseYamlLite(body);
      designMerge(parsed.data, one.data);
      parsed.errors.push(...one.errors);
    }

    // Duplicate top-level keys overwrite silently in YAML; catch them in the source.
    const dupes = [];
    const seen = new Set();
    for (const line of (frontMatter || '').split('\n')) {
      const m = line.match(/^([A-Za-z][\w-]*):/);
      if (!m) continue;
      if (seen.has(m[1])) dupes.push(m[1]);
      seen.add(m[1]);
    }

    const tokens = parsed.data;
    const tokenPaths = designFlatten(tokens);
    const groups = designGroups(tokens);
    const counts = designCounts(tokens);

    // Prose: everything outside fenced blocks and front matter.
    let prose = text;
    if (fmMatch) prose = prose.slice(fmMatch[0].length);
    prose = prose.replace(/```[\s\S]*?```/g, '\n');

    const headings = base.lines
      .map((l, i) => ({ line: l, index: i }))
      .filter((o) => /^##\s+/.test(o.line))
      .map((o) => ({ title: o.line.replace(/^##\s+/, '').trim(), index: o.index }));

    const sectionBodies = {};
    for (let i = 0; i < headings.length; i += 1) {
      const start = headings[i].index + 1;
      const end = i + 1 < headings.length ? headings[i + 1].index : base.lines.length;
      sectionBodies[headings[i].title] = base.lines.slice(start, end).join('\n');
    }

    const refs = [];
    const refRe = /(^|[^$\\])\{([A-Za-z][\w.-]*)\}/g;
    let rm;
    while ((rm = refRe.exec(text))) {
      refs.push({ path: rm[2], at: rm.index });
    }

    return {
      text,
      prose,
      lines: base.lines,
      nonEmpty: base.nonEmpty,
      chars: text.length,
      tokens: base.tokens,
      words: base.words,
      codeBlocks: base.codeBlocks,
      headings,
      sectionBodies,
      frontMatter,
      yamlBlocks: yamlBlocks.length,
      data: tokens,
      tokenPaths,
      groups,
      counts,
      refs,
      yamlErrors: parsed.errors,
      duplicateKeys: dupes,
    };
  }

  function resolveToken(d, value, hops) {
    let v = value;
    let n = hops || 0;
    while (typeof v === 'string' && n < 4) {
      const m = v.trim().match(/^\{([A-Za-z][\w.-]*)\}$/);
      if (!m) break;
      v = d.tokenPaths.get(m[1]);
      n += 1;
    }
    return v;
  }

  function designColor(value) {
    if (typeof value !== 'string') return null;
    let s = value.trim().toLowerCase();
    if (!s) return null;
    if (NAMED_COLORS[s]) s = NAMED_COLORS[s];

    let m = s.match(/^#([0-9a-f]{3,8})$/);
    if (m) {
      let hex = m[1];
      if (hex.length === 3 || hex.length === 4) hex = hex.split('').map((c) => c + c).join('');
      if (hex.length !== 6 && hex.length !== 8) return null;
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    }

    m = s.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const parts = m[1].split(/[,/\s]+/).filter(Boolean);
      if (parts.length < 3) return null;
      const num = (p) => (p.endsWith('%') ? (parseFloat(p) * 255) / 100 : parseFloat(p));
      const rgb = parts.slice(0, 3).map(num);
      if (rgb.some((x) => Number.isNaN(x))) return null;
      return rgb.map((x) => Math.max(0, Math.min(255, x)));
    }

    m = s.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*[\d.]+%?)?\s*\)$/);
    if (m) {
      const L = m[2] === '%' ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
      const C = parseFloat(m[3]);
      const H = (parseFloat(m[4]) * Math.PI) / 180;
      const a = C * Math.cos(H);
      const b = C * Math.sin(H);
      const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
      const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
      const s_ = L - 0.0894841775 * a - 1.291485548 * b;
      const l3 = l_ * l_ * l_;
      const m3 = m_ * m_ * m_;
      const s3 = s_ * s_ * s_;
      const lin = [
        4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
        -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
        -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
      ];
      const gamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
      return lin.map((c) => Math.max(0, Math.min(255, Math.round(gamma(c) * 255))));
    }

    return null;
  }

  function designLuminance(rgb) {
    const f = (c) => {
      const x = c / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }

  function designContrast(a, b) {
    const la = designLuminance(a);
    const lb = designLuminance(b);
    const light = Math.max(la, lb);
    const dark = Math.min(la, lb);
    return (light + 0.05) / (dark + 0.05);
  }

  function designPairs(d) {
    const out = [];
    const comps = d.data.components;
    if (!comps || typeof comps !== 'object') return out;
    for (const [name, props] of Object.entries(comps)) {
      if (!props || typeof props !== 'object') continue;
      const bg = designColor(resolveToken(d, props.backgroundColor));
      const fg = designColor(resolveToken(d, props.textColor));
      if (!bg || !fg) continue;
      out.push({ name, ratio: designContrast(bg, fg) });
    }
    return out;
  }

  const VAGUE_ADJECTIVES =
    /\b(beautiful|modern|clean|minimal|minimalist|sleek|stunning|delightful|seamless|elegant|premium|vibrant|intuitive|world-class|cutting-edge|state-of-the-art|gorgeous|powerful|effortless|pixel-perfect|best-in-class|polished)\b|미려한|세련된|깔끔한|모던한|고급스러운|아름다운|美しい|洗練|モダン/gi;

  const DESIGN_SIGNAL = /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b|\{[A-Za-z][\w.-]*\}|\b\d+(?:\.\d+)?(?:px|rem|em|ms|%)\b|`[^`]+`/i;

  const DESIGN_CHECKS = [
    {
      id: 'tokens',
      no: '01',
      title: 'Values, not just prose',
      weight: 12,
      run(d) {
        const n = d.tokenPaths.size;
        const c = d.counts;
        const parts = [];
        if (c.colors) parts.push(`${c.colors} colors`);
        if (c.typography) parts.push(`${c.typography} type styles`);
        if (c.spacing) parts.push(`${c.spacing} spacing`);
        if (c.rounded) parts.push(`${c.rounded} radii`);
        if (c.components) parts.push(`${c.components} components`);
        const evidence = n
          ? `${n} token values${parts.length ? ' · ' + parts.join(' · ') : ''}${d.frontMatter ? ' · front matter' : ''}${d.yamlBlocks ? ` · ${d.yamlBlocks} yaml block${d.yamlBlocks > 1 ? 's' : ''}` : ''}`
          : d.frontMatter || d.yamlBlocks
            ? 'YAML present but no token values could be read'
            : 'no YAML tokens anywhere';
        if (n >= 6) return { status: 'pass', evidence };
        if (n > 0) {
          return {
            status: 'warn',
            evidence,
            fix: 'Six values is a start, not a system. Add the rest of the palette, a type scale, spacing, and the components that use them.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Open with a YAML block: colors, typography, spacing, rounded, components. An agent cannot hold "warm and premium" to a value.',
        };
      },
    },
    {
      id: 'rationale',
      no: '02',
      title: 'Prose that explains each token group',
      weight: 8,
      run(d) {
        const groups = Object.keys(d.groups).filter((k) => k !== 'components');
        if (!groups.length) {
          return { status: 'skip', evidence: 'no token groups to explain yet' };
        }
        const SECTION_FOR_GROUP = {
          colors: 'Colors',
          typography: 'Typography',
          spacing: 'Layout',
          rounded: 'Shapes',
          motion: 'Motion & Micro-interaction',
          components: 'Components',
        };
        const covered = [];
        const missing = [];
        for (const g of groups) {
          const want = SECTION_FOR_GROUP[g];
          const alias = (DESIGN_SECTIONS.find((s) => s[0] === want) || [want, [String(want).toLowerCase()]])[1];
          const key = Object.keys(d.sectionBodies).find((k) => alias.includes(k.toLowerCase()));
          const body = key ? d.sectionBodies[key] : '';
          const clean = body.replace(/^#{1,6}\s.*$/gm, '').replace(/\s+/g, ' ').trim();
          if (clean.length >= 100) covered.push(`${g} ${clean.length} chars`);
          else if (key) missing.push(`${g} (section under 100 chars)`);
          else missing.push(`${g} (no section)`);
        }
        const evidence = `${covered.length} of ${groups.length} token groups have a prose section${covered.length ? ' (' + covered.join(' · ') + ')' : ''}${missing.length ? ' · ' + missing.join(' · ') : ''}`;
        if (!missing.length) return { status: 'pass', evidence };
        if (covered.length) {
          return {
            status: 'warn',
            evidence,
            fix: 'Each token group needs a paragraph saying when to use it and when not to. The agent reads the prose when two tokens both look plausible.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Tokens without prose get applied to everything. Under each ## section, write two sentences on where that group applies.',
        };
      },
    },
    {
      id: 'refs',
      no: '03',
      title: 'Token references resolve',
      weight: 14,
      run(d) {
        const refs = d.refs;
        const unresolved = [];
        const seen = new Set();
        for (const r of refs) {
          if (d.tokenPaths.has(r.path) || seen.has(r.path)) continue;
          seen.add(r.path);
          unresolved.push(r.path);
        }
        const evidence = refs.length
          ? `${refs.length} reference${refs.length > 1 ? 's' : ''} · ${unresolved.length ? 'unresolved: ' + unresolved.slice(0, 4).map((p) => '{' + p + '}').join(' · ') : 'all resolve'}`
          : d.tokenPaths.size
            ? 'no references at all: values are written twice instead of pointed at'
            : 'no token references to resolve';
        if (unresolved.length) {
          return {
            status: 'fail',
            evidence,
            fix: 'Every <code>{path}</code> must name a token that exists. A dangling reference is a value the agent silently invents.',
          };
        }
        if (refs.length >= 3) return { status: 'pass', evidence };
        if (refs.length) {
          return {
            status: 'warn',
            evidence,
            fix: 'Components should point at tokens (<code>{colors.primary}</code>), not repeat the hex. One palette change should not need twenty edits.',
          };
        }
        return {
          status: 'warn',
          evidence,
          fix: 'Link components to tokens with <code>{colors.x}</code>. Repeated literals drift the first time someone edits one of them.',
        };
      },
    },
    {
      id: 'contrast',
      no: '04',
      title: 'Component contrast',
      weight: 12,
      run(d) {
        const pairs = designPairs(d);
        if (!pairs.length) {
          return { status: 'skip', evidence: 'no component has both a background and a text color to measure' };
        }
        const low = pairs.filter((p) => p.ratio < 4.5).sort((a, b) => a.ratio - b.ratio);
        const worst = pairs.reduce((min, p) => (p.ratio < min.ratio ? p : min), pairs[0]);
        const evidence = `${pairs.length} pair${pairs.length > 1 ? 's' : ''} measured · lowest ${worst.ratio.toFixed(2)}:1 (${worst.name})${low.length ? ' · ' + low.length + ' below 4.5:1' : ''}`;
        if (!low.length) return { status: 'pass', evidence };
        if (low.length === 1) {
          return {
            status: 'warn',
            evidence,
            fix: 'One pair misses WCAG AA. Darken the text or lighten the surface until it reaches 4.5:1, then write the new value as a token.',
          };
        }
        return {
          status: 'fail',
          evidence: evidence + ' · ' + low.slice(0, 3).map((p) => `${p.name} ${p.ratio.toFixed(2)}:1`).join(' · '),
          fix: 'More than one component pair fails AA. Fix the pair tokens rather than each component, or the same failure returns with the next variant.',
        };
      },
    },
    {
      id: 'components',
      no: '05',
      title: 'Components defined from tokens',
      weight: 12,
      run(d) {
        const comps = d.data.components;
        const names = comps && typeof comps === 'object' ? Object.keys(comps) : [];
        if (!names.length) {
          return {
            status: 'fail',
            evidence: 'no components block: every screen decides its own button',
            fix: 'Name the six screens repeat: button, input, card, table row, nav item, modal. Map each one to tokens so variants do not fork.',
          };
        }
        const badProps = [];
        for (const [name, props] of Object.entries(comps)) {
          if (!props || typeof props !== 'object') continue;
          for (const key of Object.keys(props)) {
            if (!COMPONENT_PROPS.includes(key)) badProps.push(`${name}.${key}`);
          }
        }
        const evidence = `${names.length} component${names.length > 1 ? 's' : ''} (${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''})${badProps.length ? ' · unknown properties: ' + badProps.slice(0, 3).join(', ') : ''}`;
        if (names.length >= 3 && !badProps.length) return { status: 'pass', evidence };
        if (names.length >= 3 && badProps.length) {
          return {
            status: 'warn',
            evidence,
            fix: 'Use the spec properties: backgroundColor, textColor, typography, rounded, padding, size, height, width. Anything else is a rule the agent cannot place.',
          };
        }
        return {
          status: 'warn',
          evidence,
          fix: 'Two components is a style guide for one screen. Add the rest of the set and give each a hover entry so states stop being improvised.',
        };
      },
    },
    {
      id: 'order',
      no: '06',
      title: 'Sections in spec order',
      weight: 8,
      run(d) {
        const found = [];
        for (const h of d.headings) {
          const lower = h.title.toLowerCase();
          const idx = DESIGN_SECTIONS.findIndex((s) => s[1].includes(lower));
          if (idx >= 0) found.push({ title: DESIGN_SECTIONS[idx][0], idx, as: h.title });
        }
        const inversions = [];
        for (let i = 1; i < found.length; i += 1) {
          if (found[i].idx < found[i - 1].idx) inversions.push(`${found[i].title} before ${found[i - 1].title}`);
        }
        const evidence = found.length
          ? `${found.length} spec sections${inversions.length ? ' · ' + inversions.slice(0, 2).join(' · ') : ' in canonical order'}`
          : 'no ## section matches the ten spec sections';
        if (found.length >= 3 && !inversions.length) return { status: 'pass', evidence };
        if (inversions.length) {
          return {
            status: 'warn',
            evidence,
            fix: 'Follow the spec order: Overview, Colors, Typography, Layout, Elevation, Shapes, Motion, Voice, Components, Do\'s and Don\'ts. Agents read top down and stop at the first gap.',
          };
        }
        return {
          status: 'warn',
          evidence,
          fix: 'Use the canonical ## headings. They are what a reader (and an agent) searches for when a screen looks wrong.',
        };
      },
    },
    {
      id: 'adjectives',
      no: '07',
      title: 'Adjectives are not rules',
      weight: 8,
      run(d) {
        const sentences = sentenceSplit(d.prose);
        const vague = [];
        for (const s of sentences) {
          VAGUE_ADJECTIVES.lastIndex = 0;
          if (!VAGUE_ADJECTIVES.test(s)) continue;
          if (DESIGN_SIGNAL.test(s)) continue;
          const clean = s.replace(/\s+/g, ' ').trim();
          if (clean.length < 12) continue;
          vague.push(clean);
        }
        const evidence = vague.length
          ? `${vague.length} sentence${vague.length > 1 ? 's' : ''} ask for a look without a value: ${quote(vague[0])}`
          : 'every adjective sentence carries a value or a token';
        if (!vague.length) return { status: 'pass', evidence };
        if (vague.length <= 2) {
          return {
            status: 'warn',
            evidence,
            fix: 'Replace each adjective with the value that produces it: which radius, which weight, which spacing. Otherwise two people and one agent read it three ways.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Rewrite the vague sentences: name the property and its value, or delete the sentence. "Clean and modern" has never changed a line of CSS.',
        };
      },
    },
    {
      id: 'verify',
      no: '08',
      title: 'A command proves it still holds',
      weight: 6,
      run(d) {
        const CMD = /(?:npx\s+(?:-p\s+)?@google\/design\.md|designmd?\s+lint|@google\/design\.md\s+lint|npm run [\w:-]*lint|rules-lint|slopgate[\w:-]*)/i;
        const m = d.text.match(CMD);
        const talks = /\b(lint|validate|verify|check)s?\b[^.\n]{0,40}\b(design|tokens|rules)\b|검증|検証/i.test(d.text);
        const evidence = m
          ? `command found: ${clip(m[0], 60)}`
          : talks
            ? 'the prose mentions validation, but shows no command'
            : 'no command anywhere in the file';
        if (m) return { status: 'pass', evidence };
        if (talks) {
          return {
            status: 'warn',
            evidence,
            fix: 'Write the command, not the intention: <code>npx @google/design.md lint DESIGN.md</code>, and say it runs before UI work.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Add one line naming the check: <code>npx @google/design.md lint DESIGN.md</code>. Without it, drift is discovered by a customer.',
        };
      },
    },
    {
      id: 'agents-ref',
      no: '09',
      title: 'AGENTS.md points here',
      weight: 10,
      run(d) {
        const agents = String(d.agentsText || '').trim();
        if (!agents) return { status: 'skip', evidence: 'no AGENTS.md pasted, so this check is not counted' };
        const named = /DESIGN\.md/i.test(agents);
        const verb = /(read|follow|consult|reference|respect|apply|load|open)[^.\n]{0,48}DESIGN\.md|DESIGN\.md[^.\n]{0,40}(before|first|for any (ui|screen|component))/i.test(agents);
        const duped = /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/i.test(agents) || /\b(?:padding|radius|font-size)\s*[:=]\s*\d/i.test(agents);
        const evidence = [
          named ? 'AGENTS.md names DESIGN.md' : 'AGENTS.md never mentions DESIGN.md',
          named && verb ? 'and tells the reader when to open it' : null,
          duped ? 'AGENTS.md repeats raw values that belong in DESIGN.md' : null,
        ]
          .filter(Boolean)
          .join(' · ');
        if (named && verb && !duped) return { status: 'pass', evidence };
        if (named) {
          return {
            status: 'warn',
            evidence,
            fix: duped
              ? 'Move the values back into DESIGN.md and leave one line in AGENTS.md that points at it. Two copies disagree within a month.'
              : 'Say when to read it: <code>Read DESIGN.md before any UI change</code>. A file nobody is told to open is decoration.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Add one line to AGENTS.md: <code>Read DESIGN.md before touching UI; do not invent colors, spacing, or type sizes.</code>',
        };
      },
    },
    {
      id: 'spec',
      no: '10',
      title: 'Spec keys and required tokens',
      weight: 10,
      run(d) {
        if (!d.tokenPaths.size) return { status: 'skip', evidence: 'no tokens to check against the schema' };
        const issues = [];
        if (d.duplicateKeys.length) issues.push(`duplicate key: ${d.duplicateKeys[0]}`);

        const tops = Object.keys(d.data || {});
        const near = [];
        for (const key of tops) {
          if (DESIGN_TOP_KEYS.includes(key)) continue;
          const close = DESIGN_TOP_KEYS.find((k) => editDistance(key.toLowerCase(), k) <= 2);
          if (close) near.push(`${key} looks like ${close}`);
        }
        if (near.length) issues.push(near.slice(0, 2).join(' · '));

        const has = (k) => !!(d.data[k] && typeof d.data[k] === 'object' && Object.keys(d.data[k]).length);
        if (has('colors') && !has('primary') && !has('colors.primary')) {
          const colors = d.data.colors;
          if (!colors || !colors.primary) issues.push('colors defined without a primary');
        }
        if (has('colors') && !has('typography')) issues.push('colors without typography: agents fall back to default fonts');
        if (has('components') && !has('spacing')) issues.push('components without a spacing scale');
        if (has('components') && !has('rounded')) issues.push('components without radii');

        const evidence = issues.length ? issues.slice(0, 3).join(' · ') : 'schema keys valid, primary color and typography present';
        if (!issues.length) return { status: 'pass', evidence };
        if (issues.length <= 2 && !d.duplicateKeys.length) {
          return {
            status: 'warn',
            evidence,
            fix: 'Close the gaps the official lint also reports: a <code>primary</code> color, typography tokens, and the spacing and radius scales the components use.',
          };
        }
        return {
          status: 'fail',
          evidence,
          fix: 'Fix the schema before anything else. Unknown keys are dropped silently, so the agent designs without the values you thought you set.',
        };
      },
    },
  ];

  function editDistance(a, b) {
    const m = a.length;
    const n = b.length;
    const row = new Array(n + 1).fill(0).map((_, i) => i);
    for (let i = 1; i <= m; i += 1) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= n; j += 1) {
        const tmp = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return row[n];
  }

  const DESIGN_BANDS = [
    { min: 90, label: 'Spec-grade', verdict: 'An agent reading this builds the screen you designed. Put the lint in CI and leave the file alone.' },
    { min: 75, label: 'Agent-ready', verdict: 'The values are in place. What is thin is the part that notices when a component drifts away from them.' },
    { min: 50, label: 'Half-specified', verdict: 'Half tokens, half intentions. The fixes below are the ones that change what gets generated today.' },
    { min: 25, label: 'Painted prose', verdict: 'It reads like a mood board and specifies like a wish. Start with six colors and three text styles.' },
    { min: 0, label: 'Decorative', verdict: 'No values an agent can use. This file changes nothing about the output.' },
  ];

  function evaluateDesign(raw, agentsRaw) {
    const d = designContext(raw);
    if (!d.text.trim()) return null;
    d.agentsText = String(agentsRaw || '');

    const results = DESIGN_CHECKS.map((check) => {
      let res;
      try {
        res = check.run(d);
      } catch (err) {
        res = { status: 'skip', evidence: 'check could not run on this input' };
      }
      return { ...check, ...res, value: VALUE[res.status] };
    });

    const applicable = results.filter((r) => r.value !== null);
    const totalWeight = applicable.reduce((s, r) => s + r.weight, 0);
    const earned = applicable.reduce((s, r) => s + r.weight * r.value, 0);
    const score = Math.round((earned / totalWeight) * 100);

    const tally = {
      pass: results.filter((r) => r.status === 'pass').length,
      warn: results.filter((r) => r.status === 'warn').length,
      fail: results.filter((r) => r.status === 'fail').length,
      skip: results.filter((r) => r.status === 'skip').length,
    };

    const band = DESIGN_BANDS.find((b) => score >= b.min);
    const fixFirst = results
      .filter((r) => r.status === 'fail' || r.status === 'warn')
      .sort((a, b) => b.weight * (1 - b.value) - a.weight * (1 - a.value))
      .slice(0, 3);

    const pairs = designPairs(d);
    const worst = pairs.length ? pairs.reduce((min, p) => (p.ratio < min.ratio ? p : min), pairs[0]).ratio : null;

    return { d, results, score, tally, band, fixFirst, worst, pairCount: pairs.length };
  }

  function renderDesign(result) {
    const root = $('#designResult');
    if (!root) return;
    if (!result) {
      root.hidden = true;
      return;
    }

    const { d, results, score, tally, band, fixFirst, worst, pairCount } = result;

    $('#designScoreNum').innerHTML = `${score}<sup>/100</sup>`;
    $('#designScoreBand').textContent = band.label;
    $('#designScoreVerdict').textContent = band.verdict;
    $('#designTally').innerHTML = [
      `<span class="is-pass">pass <b>${tally.pass}</b></span>`,
      `<span class="is-warn">warn <b>${tally.warn}</b></span>`,
      `<span class="is-fail">fail <b>${tally.fail}</b></span>`,
      tally.skip ? `<span>n/a <b>${tally.skip}</b></span>` : '',
    ].join('');

    $('#designMetrics').innerHTML = [
      ['lines (non-empty)', d.nonEmpty.length.toLocaleString('en-US')],
      ['token values', d.tokenPaths.size.toLocaleString('en-US')],
      ['colors', String(d.counts.colors)],
      ['type styles', String(d.counts.typography)],
      ['components', String(d.counts.components)],
      ['references', String(d.refs.length)],
      ['lowest contrast', worst ? worst.toFixed(2) + ':1' : 'n/a'],
    ]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`)
      .join('');

    const bar = $('#designBarFill');
    bar.style.width = '0%';
    requestAnimationFrame(() => {
      bar.style.width = score + '%';
    });

    $('#designChecks').innerHTML = results
      .map(
        (r) => `
      <li class="check check--${r.status}">
        <div class="check__mark">${MARK[r.status]}</div>
        <div class="check__body">
          <h3 class="check__title"><span>${r.no}</span> ${r.title}</h3>
          <p class="check__evidence">${escapeHtml(r.evidence)}</p>
          ${r.fix && r.status !== 'pass' ? `<p class="check__fix">${r.fix}</p>` : ''}
        </div>
        <div class="check__weight"><b>${r.weight}</b> pt</div>
      </li>`
      )
      .join('');

    const fixList = $('#designFixFirst');
    if (fixList) {
      if (fixFirst.length) {
        fixList.hidden = false;
        fixList.innerHTML = `
        <h3>Fix first</h3>
        <ol>${fixFirst
          .map((r) => `<li><b>${r.no} · ${r.title}</b><span> (${r.weight}pt)</span> — ${r.fix || r.evidence}</li>`)
          .join('')}</ol>`;
      } else {
        fixList.hidden = true;
      }
    }

    root.hidden = false;
    window.__lastDesignReport = { result };
  }

  function designMarkdown({ result }) {
    const { score, band, tally, d, results } = result;
    const lines = [
      '# DESIGN.md Linter report',
      '',
      `**${score}/100 — ${band.label}**`,
      `${d.nonEmpty.length} non-empty lines · ${d.tokenPaths.size} token values · ${tally.pass} pass / ${tally.warn} warn / ${tally.fail} fail`,
      '',
    ];
    for (const r of results) lines.push(`- [${MARK[r.status]}] ${r.no} ${r.title} (${r.weight}pt): ${r.evidence}`);
    lines.push('', 'Checked with the free AGENTS.md & DESIGN.md Linter (browser-only, nothing uploaded).');
    return lines.join('\n');
  }

  const DESIGN_SAMPLES = {
    prose: `# DESIGN.md

## Overview
We are building a beautiful, modern product for teams that care about craft.
The interface should feel clean, premium and effortless.

## Colors
Use a sophisticated palette with a strong accent for interactive elements.
The background should feel soft and the text should be easy to read.

## Typography
Headings should feel confident. Body copy should be comfortable to read.
Keep the interface polished and minimal at every size.

## Components
Buttons should look great and have a subtle hover state. Cards should feel light and airy.
The navigation should stay out of the way.

## Do's and Don'ts
Do keep things simple. Don't overload the screen.
`,

    broken: `---
name: Ember
colors:
  primary: "#1A1C1E"
  secondary: "#6C7278"
  tertiary: "#B8422E"
  surface: "#F7F5F2"
rounded:
  sm: 4px
  md: 8px
spacing:
  sm: 8px
  md: 16px
components:
  button-primary:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.sm}"
    padding: 12px
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
  badge-danger:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.tertiary}"
    rounded: "{rounded.lg}"
    shadow: "0 2px 8px rgba(0,0,0,0.08)"
---

## Overview
Warm ink on limestone. The product should feel timeless.

## Components
The buttons are the main interaction. Cards hold the content.

## Colors
The palette is ink, slate and clay.

## Typography
Set headlines in Public Sans at 48px, body at 16px.
`,

    spec: `---
version: alpha
name: Heritage
colors:
  primary: "#1A1C1E"
  secondary: "#6C7278"
  tertiary: "#B8422E"
  neutral: "#F7F5F2"
  on-tertiary: "#FFFFFF"
  border: "#D8D4CB"
typography:
  h1:
    fontFamily: Public Sans
    fontSize: 3rem
    fontWeight: 600
    lineHeight: 1.05
  body-md:
    fontFamily: Public Sans
    fontSize: 1rem
    lineHeight: 1.6
  label-caps:
    fontFamily: Space Grotesk
    fontSize: 0.75rem
    letterSpacing: 0.08em
rounded:
  sm: 4px
  md: 8px
  lg: 12px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 32px
motion:
  quick:
    duration: 120ms
    timingFunction: ease-out
  settle:
    duration: 240ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
components:
  button-primary:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.sm}"
    padding: 12px
  button-primary-hover:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.neutral}"
    rounded: "{rounded.sm}"
    padding: 12px
  button-secondary:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    rounded: "{rounded.sm}"
    padding: 12px
  card-elevated:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: 24px
  input-field:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.primary}"
    rounded: "{rounded.sm}"
    padding: 12px
---

## Overview
Architectural minimalism with a journalistic edge: a matte broadsheet, not a glass dashboard. Ink on warm limestone, one clay accent, and rules instead of shadows.

## Colors
Primary is deep ink for text and rules. Tertiary is Boston Clay, the only interactive color, and it never appears as a background behind body copy. Neutral is the page itself, warmer than white so photography sits without a white halo.

## Typography
Three styles only. H1 is Public Sans 600 at 3rem with 1.05 leading; body is 1rem at 1.6; caps labels are Space Grotesk at 0.75rem with 0.08em tracking. Numbers in tables use tabular figures.

## Layout
The page runs on a 4px grid with a 68ch measure. Panels sit inside a 1120px column; nothing is centred by eye.

## Shapes
Radii are 4, 8 and 12px. A card is 8px; a button is 4px; a modal header is 12px. Nothing is pill-shaped, because a pill reads as an action and this product has one action per screen.

## Motion & Micro-interaction
Two durations: 120ms for state changes and 240ms for panels. Every transition respects prefers-reduced-motion; nothing moves further than 8px.

## Voice & Content Strategy
Labels are verbs and sentence case: Save changes, not Submit. Errors say what happened and what to do next. No exclamation marks anywhere in the product.

## Components
Six components carry the product: two buttons, an input, a card, a table row and a modal. Hover variants exist as separate entries so no state is invented at implementation time.

## Do's and Don'ts
Do use the clay accent once per screen. Don't put body copy on clay, don't add a gradient, and don't introduce a radius that is not in the scale.

Before any UI change, run \`npx @google/design.md lint DESIGN.md\` and keep the error count at zero.
`,
  };

  /* --------------------------------------------------------------- design wire */

  const designInput = $('#designInput');
  const designCounter = $('#designCounter');
  const agentsInput = $('#agentsForDesign');

  function updateDesignCounter() {
    if (!designInput || !designCounter) return;
    const text = designInput.value;
    const lines = text ? text.split('\n').length : 0;
    designCounter.textContent = `${lines} lines · ${text.length.toLocaleString('en-US')} chars`;
  }

  function runDesignCheck(scroll) {
    if (!designInput) return;
    const result = evaluateDesign(designInput.value, agentsInput ? agentsInput.value : '');
    if (!result) {
      $('#designResult').hidden = true;
      return;
    }
    renderDesign(result);
    if (scroll) $('#designResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function setDesignSample(key) {
    if (!designInput || !DESIGN_SAMPLES[key]) return;
    designInput.value = DESIGN_SAMPLES[key];
    updateDesignCounter();
    runDesignCheck(true);
  }

  if (designInput) {
    designInput.addEventListener('input', updateDesignCounter);
    designInput.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        runDesignCheck(true);
      }
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        const start = designInput.selectionStart;
        const end = designInput.selectionEnd;
        designInput.setRangeText('  ', start, end, 'end');
      }
    });
    if (agentsInput) agentsInput.addEventListener('input', updateDesignCounter);

    const btn = $('#designCheckBtn');
    if (btn) btn.addEventListener('click', () => runDesignCheck(true));

    $$('[data-design-sample]').forEach((b) => {
      b.addEventListener('click', () => setDesignSample(b.getAttribute('data-design-sample')));
    });

    const copy = $('#designCopyBtn');
    if (copy) {
      copy.addEventListener('click', async () => {
        if (!window.__lastDesignReport) return;
        const md = designMarkdown(window.__lastDesignReport);
        try {
          await navigator.clipboard.writeText(md);
          const old = copy.textContent;
          copy.textContent = 'Copied';
          setTimeout(() => (copy.textContent = old), 1600);
        } catch (err) {
          window.prompt('Copy the report:', md);
        }
      });
    }

    const clear = $('#designClearBtn');
    if (clear) {
      clear.addEventListener('click', () => {
        designInput.value = '';
        if (agentsInput) agentsInput.value = '';
        updateDesignCounter();
        $('#designResult').hidden = true;
        designInput.focus();
      });
    }

    updateDesignCounter();
  }

  /* ------------------------------------------------------------------ tabs */

  const TAB_BUTTONS = $$('[role="tab"]');

  function activateTab(name, options) {
    if (!TAB_BUTTONS.length) return;
    const opts = options || {};
    TAB_BUTTONS.forEach((b) => {
      const on = b.getAttribute('data-tab') === name;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(b.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (opts.focus) {
      const btn = TAB_BUTTONS.find((b) => b.getAttribute('data-tab') === name);
      if (btn) btn.focus();
    }
    if (opts.history !== false && history.replaceState) {
      const url = new URL(location.href);
      url.searchParams.delete('design');
      url.searchParams.delete('sample');
      if (name === 'agents') url.searchParams.delete('tab');
      else url.searchParams.set('tab', name);
      history.replaceState(null, '', url.toString());
    }
  }

  TAB_BUTTONS.forEach((b) => {
    b.addEventListener('click', () => activateTab(b.getAttribute('data-tab')));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const i = TAB_BUTTONS.indexOf(b);
      const next = TAB_BUTTONS[(i + (e.key === 'ArrowRight' ? 1 : TAB_BUTTONS.length - 1)) % TAB_BUTTONS.length];
      activateTab(next.getAttribute('data-tab'), { focus: true });
    });
  });

  // Deep link: ?sample=production opens with that sample checked.
  const params = new URLSearchParams(location.search);
  const sample = params.get('sample');
  if (sample && SAMPLES[sample]) {
    input.value = SAMPLES[sample];
    updateCounter();
    render(evaluate(input.value));
  }

  const designSample = params.get('design');
  if (designSample && DESIGN_SAMPLES[designSample]) {
    activateTab('design');
    setDesignSample(designSample);
  } else if (params.get('tab') === 'design') {
    activateTab('design');
  }
})();
