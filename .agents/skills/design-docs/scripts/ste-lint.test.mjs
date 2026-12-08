// Self-test for ste-lint.mjs. No dependencies; Node 20+.
//   node --test <skill-dir>/scripts/ste-lint.test.mjs
// Each test writes a tiny fixture to a temporary folder and runs the lint as a person would.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LINT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ste-lint.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ste-lint-test-'));
let counter = 0;

// Writes a fixture and lints it. Returns the parsed --json output and the exit status.
function lintText(text, flags = [], cwd = tmp) {
  const file = path.join(cwd, `fixture-${++counter}.md`);
  fs.writeFileSync(file, text);
  return { file, ...run([file, ...flags], cwd) };
}
function run(args, cwd = tmp) {
  const r = spawnSync(process.execPath, [LINT, ...args, '--json'], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* usage error: no JSON */ }
  const text = spawnSync(process.execPath, [LINT, ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, json, findings: json ? json.results.flatMap(x => x.findings) : [], stderr: r.stderr, text: text.stdout };
}
const rules = (findings, rule) => findings.filter(f => f.rule === rule);
const doc = body => `# Title\n\n## Overview\n\n${body}\n\n## Related documents\n\nNone.\n`;

// ---- 1. CJK sentences, joining and word counts

test('CJK: one 。 ends a sentence, so a paragraph of short sentences passes', () => {
  const s = '本システムは日次でセルを判定する。結果は監査テーブルに書く。失敗した実行は再試行しない。';
  const { findings } = lintText(doc(s.repeat(2)));
  assert.equal(rules(findings, 'sentence-length').length, 0);
});

test('CJK: a sentence over 60 characters warns, over 80 characters errors', () => {
  const unit = 'あいうえおかきくけこ'; // 10 characters
  const w = lintText(doc(unit.repeat(6) + 'さ。')).findings; // 62 + 。 (63 characters)
  assert.deepEqual(rules(w, 'sentence-length').map(f => f.severity), ['warning']);
  const e = lintText(doc(unit.repeat(8) + 'さ。')).findings; // 83 characters
  assert.deepEqual(rules(e, 'sentence-length').map(f => f.severity), ['error']);
  const ok = lintText(doc(unit.repeat(5) + 'さ。')).findings; // 52 characters
  assert.equal(rules(ok, 'sentence-length').length, 0);
});

test('CJK: English sentences keep the 25-word limit', () => {
  const long = Array.from({ length: 26 }, () => 'word').join(' ') + '.';
  assert.equal(rules(lintText(doc(long)).findings, 'sentence-length').length, 1);
});

test('CJK: wrapped lines join without a space when both sides are CJK', () => {
  const half = 'あいうえおかきくけこ'.repeat(5);
  const text = doc(`${half}\n${half}さ。`);
  const [f] = rules(lintText(text).findings, 'sentence-length');
  assert.ok(f, 'the joined sentence is too long');
  assert.ok(f.excerpt.includes('けこあいう'), `excerpt joins the lines: ${f.excerpt}`);
  const latin = rules(lintText(doc(`${half}\nabc ${half}さ。`)).findings, 'sentence-length')[0];
  assert.ok(latin.excerpt.includes('けこ abc'), 'CJK next to Latin keeps the space');
});

test('CJK: cell length counts about 2.5 characters as one word', () => {
  const cell = n => `# T\n\n| No. | Note |\n|---|---|\n| 1 | ${'あ'.repeat(n)} |\n`;
  assert.equal(rules(lintText(cell(60)).findings, 'cell-length').length, 0); // 24 words
  assert.equal(rules(lintText(cell(70)).findings, 'cell-length').length, 1); // 28 words
});

test('CJK: document length uses the CJK word count', () => {
  const para = '日本語の文を書く。'.repeat(6);
  const big = n => doc(Array.from({ length: n }, () => para).join('\n\n'));
  // 48 CJK letters per paragraph = 20 words
  const info = lintText(big(130)).findings; // ~2,600 words
  assert.deepEqual(rules(info, 'doc-length').map(f => f.severity), ['info']);
  const warn = lintText(big(210)).findings; // ~4,200 words
  assert.deepEqual(rules(warn, 'doc-length').map(f => f.severity), ['warning']);
});

// ---- 2. Code map

test('structure: a trailing Code map after Related documents is not a misplaced last section', () => {
  const withMap = `# T\n\n## Overview\n\nText here.\n\n## Related documents\n\nNone.\n\n## Code map\n\n| No. | Concern | Location |\n|---|---|---|\n| 1 | Check | \`apps/api/src/\` |\n`;
  assert.equal(rules(lintText(withMap).findings, 'structure').length, 0);
  const wrong = `# T\n\n## Overview\n\nText here.\n\n## Details\n\nMore text.\n\n## Code map\n\nNone.\n`;
  assert.equal(rules(lintText(wrong).findings, 'structure').filter(f => /last section/.test(f.message)).length, 1);
});

// ---- 3. dash-aside

test('dash-aside: a "term — description" item is not an aside', () => {
  const body = ['- **Term** — what it means.', '- `code_name` — what it holds.', '- **Term**（補足）— 説明。', '', '用語 — 説明する。'].join('\n');
  assert.equal(rules(lintText(doc(body)).findings, 'dash-aside').length, 0);
});

test('dash-aside: a dash after a finished sentence still warns', () => {
  const body = 'The worker stops. The api retries the call — and logs the error.';
  assert.equal(rules(lintText(doc(body)).findings, 'dash-aside').length, 1);
  const second = '- **Term** — the api retries the call — and logs the error.';
  assert.equal(rules(lintText(doc(second)).findings, 'dash-aside').length, 1);
});

// ---- 4. placeholder and rhetoric

test('placeholder: TBD in an identifier such as TBD-8 is not a placeholder', () => {
  const ok = lintText(doc('See PRD TBD-8 for the limit.')).findings;
  assert.equal(rules(ok, 'placeholder').length, 0);
  assert.equal(rules(lintText(doc('The limit is TBD.')).findings, 'placeholder').length, 1);
});

test('rhetoric: "us" in a unit name is not a pronoun, "we" still is', () => {
  assert.equal(rules(lintText(doc('The column is Datetime(us, UTC).')).findings, 'rhetoric').length, 0);
  assert.equal(rules(lintText(doc('We retry the call.')).findings, 'rhetoric').length, 1);
});

// ---- 5. ste-lint-disable-next-line

test('disable comment: switches one rule off for the next line and is not a placeholder', () => {
  const body = [
    '<!-- ste-lint-disable-next-line code-path -->',
    'The base class calls `run()` once.',
    '',
    'The base class calls `execute()` once.',
  ].join('\n');
  const { findings } = lintText(doc(body));
  assert.equal(rules(findings, 'placeholder').length, 0);
  assert.deepEqual(rules(findings, 'code-path').map(f => f.excerpt), ['The base class calls `execute()` once.']);
});

test('disable comment: a comment without a rule is still a template comment', () => {
  const { findings } = lintText(doc('<!-- ste-lint-disable-next-line -->\nText here.'));
  assert.equal(rules(findings, 'placeholder').length, 1);
});

test('disable comment: other rules on the same line still fire', () => {
  const body = '<!-- ste-lint-disable-next-line code-path -->\nWe call `run()` once.';
  const { findings } = lintText(doc(body));
  assert.equal(rules(findings, 'code-path').length, 0);
  assert.equal(rules(findings, 'rhetoric').length, 1);
});

// ---- 6. Japanese vague-reference and history terms

test('Japanese: 上記 下記 前述 後述 同じ理由 are vague references', () => {
  for (const w of ['上記', '下記', '前述', '後述', '同じ理由']) {
    assert.equal(rules(lintText(doc(`${w}のとおりに書く。`)).findings, 'vague-reference').length, 1, w);
  }
});

test('Japanese: かつて 以前 従来 are history words, 現在 and 旧 are not', () => {
  for (const w of ['かつて', '以前', '従来']) {
    assert.equal(rules(lintText(doc(`${w}は別の表を使う。`)).findings, 'history').length, 1, w);
  }
  for (const w of ['現在', '旧']) {
    assert.equal(rules(lintText(doc(`${w}の値を書く。`)).findings, 'history').length, 0, w);
  }
});

// ---- 7. --delta

const DELTA = [
  '# Change title', // 1
  '', // 2
  '## CONTEXT', // 3
  '', // 4
  'Previously we used a legacy table. We chose this way — see above; it is TODO.', // 5
  '', // 6
  '## Durable Design: openspec/designs/example.md', // 7
  '', // 8
  '### ADDED', // 9
  '', // 10
  '#### Section: New part', // 11
  '', // 12
  'Placement: ## after "Overview"', // 13
  '', // 14
  'The worker retries the job. It uses `run_id`.', // 15
  '', // 16
  '### MODIFIED', // 17
  '', // 18
  '#### Section: Old part', // 19
  '', // 20
  'The api uses the legacy path.', // 21
  '', // 22
  '### REMOVED', // 23
  '', // 24
  '#### Section: Gone part', // 25
  '', // 26
  'Reason: We no longer need it, previously it was used.', // 27
  '', // 28
].join('\n');

test('--delta: lints durable text only, with the original line numbers', () => {
  const { findings, status } = lintText(DELTA, ['--delta']);
  assert.deepEqual(findings.map(f => [f.line, f.rule]), [[21, 'history']]);
  assert.equal(status, 0);
  // without --delta the CONTEXT text and the missing sections are reported
  const full = lintText(DELTA).findings;
  assert.ok(rules(full, 'placeholder').length >= 1);
  assert.ok(rules(full, 'structure').length >= 1);
});

test('--delta: does not apply structure, diagram or doc-length rules to entries', () => {
  const { findings } = lintText(DELTA, ['--delta', '--kind', 'overview']);
  assert.equal(rules(findings, 'structure').length, 0);
  assert.equal(rules(findings, 'diagram').length, 0);
  assert.equal(rules(findings, 'doc-length').length, 0);
});

test('--delta: a REPLACED fence is linted as a whole document with the full rules', () => {
  const text = [
    '# Change', '', '## CONTEXT', '', 'We chose this.', '', '## Durable Design: openspec/designs/x.md', '', '### REPLACED', '',
    '````markdown', // 11
    '# Doc', '', '## Details', '', 'The worker retries.', '', '```text', 'a/b.ts', '```', '', '## Related documents', '', 'None.',
    '````', '',
  ].join('\n');
  const { findings } = lintText(text, ['--delta', '--kind', 'component']);
  const s = rules(findings, 'structure');
  assert.ok(s.some(f => /first section is "Details"/.test(f.message)), 'structure rule applies inside the fence');
  assert.ok(s.some(f => /needs a "## responsibilities"/.test(f.message)));
  assert.equal(rules(findings, 'rhetoric').length, 0, 'CONTEXT is still excluded');
});

test('--delta: an entry for the Code map keeps the code-path exemption', () => {
  const text = [
    '# C', '', '## CONTEXT', '', 'Text.', '', '## Durable Design: openspec/designs/x.md', '', '### MODIFIED', '',
    '#### Section: Code map', '', '| No. | Concern | Location |', '|---|---|---|', '| 1 | Check | `src/app/check.ts` |', '',
    '#### Section: Checks', '', 'The api calls `src/app/check.ts` once.', '',
  ].join('\n');
  const f = rules(lintText(text, ['--delta']).findings, 'code-path');
  assert.deepEqual(f.map(x => x.line), [19]);
});

// ---- 8. --baseline

function gitRepo() {
  const dir = fs.mkdtempSync(path.join(tmp, 'repo-'));
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  return { dir, git };
}

test('--baseline: reports only new findings, matched by rule and excerpt, not by line', () => {
  const { dir, git } = gitRepo();
  const file = path.join(dir, 'doc.md');
  fs.writeFileSync(file, doc('We retry the call.'));
  git('add', '.'); git('commit', '-q', '-m', 'one');
  // add a paragraph above (lines shift) and a new finding below
  fs.writeFileSync(file, doc('A new first paragraph.\n\nWe retry the call.\n\nWe log the error.'));
  const r = run([file, '--baseline', 'HEAD'], dir);
  assert.deepEqual(rules(r.findings, 'rhetoric').map(f => f.excerpt), ['We log the error.']);
  assert.match(r.text, /baseline HEAD: 0 new errors, 1 new warnings \(\d+ existing\)/);
  assert.equal(r.status, 0);
  assert.ok(r.json.baseline.existing >= 1);
});

test('--baseline: exit 1 only for new errors', () => {
  const { dir, git } = gitRepo();
  const file = path.join(dir, 'doc.md');
  fs.writeFileSync(file, doc('The limit is TBD.'));
  git('add', '.'); git('commit', '-q', '-m', 'one');
  assert.equal(run([file, '--baseline', 'HEAD'], dir).status, 0, 'an existing error is not reported');
  fs.writeFileSync(file, doc('The limit is TBD.\n\nThe size is TODO.'));
  const r = run([file, '--baseline', 'HEAD'], dir);
  assert.equal(r.status, 1);
  assert.match(r.text, /baseline HEAD: 1 new errors, 0 new warnings/);
});

test('--baseline: a file that is absent at the ref is all new', () => {
  const { dir, git } = gitRepo();
  fs.writeFileSync(path.join(dir, 'other.md'), 'x\n');
  git('add', '.'); git('commit', '-q', '-m', 'one');
  const file = path.join(dir, 'new.md');
  fs.writeFileSync(file, doc('We retry the call.'));
  const r = run([file, '--baseline', 'HEAD'], dir);
  assert.equal(rules(r.findings, 'rhetoric').length, 1);
  assert.match(r.text, /baseline HEAD: 0 new errors, 1 new warnings \(0 existing\)/);
  assert.deepEqual(r.json.baseline.absent, [file]);
});

test('--baseline: the path is relative to the repo root, also from a subfolder', () => {
  const { dir, git } = gitRepo();
  fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
  const file = path.join(dir, 'a', 'b', 'doc.md');
  fs.writeFileSync(file, doc('We retry the call.'));
  git('add', '.'); git('commit', '-q', '-m', 'one');
  const r = run(['doc.md', '--baseline', 'HEAD'], path.join(dir, 'a', 'b'));
  assert.equal(r.findings.length, 0);
  assert.deepEqual(r.json.baseline.absent, []);
});

test('--baseline: works with --delta', () => {
  const { dir, git } = gitRepo();
  const file = path.join(dir, 'change.md');
  fs.writeFileSync(file, DELTA);
  git('add', '.'); git('commit', '-q', '-m', 'one');
  fs.writeFileSync(file, DELTA.replace('The api uses the legacy path.', 'The api uses the legacy path.\n\nWe log it.'));
  const r = run([file, '--delta', '--baseline', 'HEAD'], dir);
  assert.deepEqual(r.findings.map(f => f.rule), ['rhetoric']);
});

test('--baseline: an unknown ref is a usage error (exit 2)', () => {
  const { dir, git } = gitRepo();
  const file = path.join(dir, 'doc.md');
  fs.writeFileSync(file, doc('Text here.'));
  git('add', '.'); git('commit', '-q', '-m', 'one');
  const r = run([file, '--baseline', 'no-such-ref'], dir);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown git ref/);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
