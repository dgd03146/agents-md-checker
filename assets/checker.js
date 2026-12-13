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

  // Deep link: ?sample=production opens with that sample checked.
  const params = new URLSearchParams(location.search);
  const sample = params.get('sample');
  if (sample && SAMPLES[sample]) {
    input.value = SAMPLES[sample];
    updateCounter();
    render(evaluate(input.value));
  }
})();
