// Writes a detailed CI report to the GitHub job summary ($GITHUB_STEP_SUMMARY),
// or to stdout when run locally. Reads the artifacts produced by the CI steps:
//   tsc.log                        output of `tsc --noEmit`
//   jest-results.json              `jest --json --outputFile`
//   coverage/coverage-summary.json `jest --coverage --coverageReporters=json-summary`
// Step outcomes come from TYPECHECK_OUTCOME and TESTS_OUTCOME (success | failure | skipped).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';

const root = process.cwd();
const stripAnsi = s => s.replace(/\u001b\[[0-9;]*m/g, '');
const readJson = path => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
const readText = path => (existsSync(path) ? stripAnsi(readFileSync(path, 'utf8')) : null);
const rel = path => relative(root, path).replaceAll('\\', '/');
const cell = s => String(s).replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
const html = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const seconds = ms => `${(ms / 1000).toFixed(1)} s`;
const pct = n => `${n.toFixed(1)}%`;
const status = outcome =>
  outcome === 'success' ? 'Passed' : outcome === 'failure' ? '**Failed**' : outcome === 'skipped' ? 'Skipped' : 'Not run';

const typecheckOutcome = process.env.TYPECHECK_OUTCOME ?? '';
const testsOutcome = process.env.TESTS_OUTCOME ?? '';

const tscLog = readText('tsc.log') ?? '';
const tscErrors = tscLog.split('\n').filter(line => /error TS\d+/.test(line));

const jest = readJson('jest-results.json');
const coverage = readJson('coverage/coverage-summary.json');

const out = [];
const overallOk = typecheckOutcome !== 'failure' && testsOutcome !== 'failure';
const sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);
const branch = process.env.GITHUB_REF_NAME ?? '';
out.push(`## CI ${overallOk ? 'passed' : 'failed'}${branch ? ` on \`${branch}\`` : ''}${sha ? ` (${sha})` : ''}`);
out.push('');

// Overview
out.push('| Check | Result | Details |');
out.push('| --- | --- | --- |');
out.push(`| Type check | ${status(typecheckOutcome)} | ${tscErrors.length ? `${tscErrors.length} error${tscErrors.length === 1 ? '' : 's'}` : 'No errors'} |`);
if (jest) {
  const failed = jest.numFailedTests + jest.numRuntimeErrorTestSuites;
  const parts = [`${jest.numPassedTests}/${jest.numTotalTests} passed`];
  if (failed) parts.push(`${failed} failed`);
  if (jest.numPendingTests) parts.push(`${jest.numPendingTests} skipped`);
  if (jest.numTodoTests) parts.push(`${jest.numTodoTests} todo`);
  const end = Math.max(...jest.testResults.map(r => r.endTime));
  parts.push(`${jest.numTotalTestSuites} suites in ${seconds(end - jest.startTime)}`);
  out.push(`| Unit tests | ${status(testsOutcome)} | ${parts.join(', ')} |`);
} else {
  out.push(`| Unit tests | ${status(testsOutcome)} | No results file |`);
}
if (coverage) {
  const t = coverage.total;
  out.push(`| Coverage | Report | Lines ${pct(t.lines.pct)}, branches ${pct(t.branches.pct)}, functions ${pct(t.functions.pct)} |`);
}
out.push('');

// Type errors
if (tscErrors.length) {
  out.push('### Type errors');
  out.push('');
  out.push('```');
  out.push(...tscErrors.slice(0, 30));
  if (tscErrors.length > 30) out.push(`... and ${tscErrors.length - 30} more`);
  out.push('```');
  out.push('');
}

if (jest) {
  // Failed tests
  const failures = [];
  for (const suite of jest.testResults) {
    const file = rel(suite.name);
    const failedAssertions = suite.assertionResults.filter(a => a.status === 'failed');
    for (const a of failedAssertions) {
      failures.push({ file, title: a.fullName, message: stripAnsi(a.failureMessages.join('\n')) });
    }
    if (suite.status === 'failed' && failedAssertions.length === 0) {
      failures.push({ file, title: '(suite failed to run)', message: stripAnsi(suite.message) });
    }
  }
  if (failures.length) {
    out.push(`### Failed tests (${failures.length})`);
    out.push('');
    out.push('| File | Test | Error |');
    out.push('| --- | --- | --- |');
    for (const f of failures.slice(0, 30)) {
      const firstLine = f.message.split('\n').map(l => l.trim()).find(Boolean) ?? '';
      out.push(`| \`${f.file}\` | ${cell(f.title)} | ${cell(firstLine).slice(0, 160)} |`);
    }
    out.push('');
    for (const f of failures.slice(0, 10)) {
      out.push(`<details><summary>${html(f.title)}</summary>`);
      out.push('');
      out.push('```');
      out.push(f.message.split('\n').filter(l => !l.includes('node_modules/') && !l.includes('node:internal')).slice(0, 40).join('\n'));
      out.push('```');
      out.push('');
      out.push('</details>');
      out.push('');
    }
  }

  // Tests by area (first folder under src/)
  const areas = new Map();
  for (const suite of jest.testResults) {
    const file = rel(suite.name);
    const parts = file.split('/');
    const area = parts[0] === 'src' && parts.length > 2 ? parts[1] : parts.length > 1 ? parts[0] : '(root)';
    const a = areas.get(area) ?? { suites: 0, tests: 0, failed: 0, ms: 0 };
    a.suites += 1;
    a.tests += suite.assertionResults.length;
    a.failed += suite.assertionResults.filter(x => x.status === 'failed').length;
    a.ms += suite.endTime - suite.startTime;
    areas.set(area, a);
  }
  out.push('<details><summary>Tests by area</summary>');
  out.push('');
  out.push('| Area | Suites | Tests | Failed | Time |');
  out.push('| --- | ---: | ---: | ---: | ---: |');
  for (const [area, a] of [...areas].sort((x, y) => y[1].tests - x[1].tests)) {
    out.push(`| ${area} | ${a.suites} | ${a.tests} | ${a.failed} | ${seconds(a.ms)} |`);
  }
  out.push('');
  out.push('</details>');
  out.push('');

  // Slowest suites
  const slowest = [...jest.testResults]
    .map(s => ({ file: rel(s.name), ms: s.endTime - s.startTime, tests: s.assertionResults.length }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 8);
  out.push('<details><summary>Slowest test files</summary>');
  out.push('');
  out.push('| File | Tests | Time |');
  out.push('| --- | ---: | ---: |');
  for (const s of slowest) out.push(`| \`${s.file}\` | ${s.tests} | ${seconds(s.ms)} |`);
  out.push('');
  out.push('</details>');
  out.push('');
}

if (coverage) {
  const t = coverage.total;
  out.push('<details><summary>Coverage</summary>');
  out.push('');
  out.push('| Metric | Covered | Total | % |');
  out.push('| --- | ---: | ---: | ---: |');
  for (const key of ['lines', 'statements', 'functions', 'branches']) {
    out.push(`| ${key[0].toUpperCase()}${key.slice(1)} | ${t[key].covered} | ${t[key].total} | ${pct(t[key].pct)} |`);
  }
  out.push('');

  const files = Object.entries(coverage)
    .filter(([name]) => name !== 'total')
    .map(([name, m]) => ({ file: rel(name), lines: m.lines }));

  // Coverage by area
  const byArea = new Map();
  for (const f of files) {
    const parts = f.file.split('/');
    const area = parts[0] === 'src' && parts.length > 2 ? parts[1] : '(other)';
    const a = byArea.get(area) ?? { covered: 0, total: 0, files: 0 };
    a.covered += f.lines.covered;
    a.total += f.lines.total;
    a.files += 1;
    byArea.set(area, a);
  }
  out.push('| Area | Files | Lines covered | % |');
  out.push('| --- | ---: | ---: | ---: |');
  for (const [area, a] of [...byArea].sort((x, y) => y[1].total - x[1].total)) {
    out.push(`| ${area} | ${a.files} | ${a.covered}/${a.total} | ${pct(a.total ? (a.covered / a.total) * 100 : 100)} |`);
  }
  out.push('');

  const lowest = files
    .filter(f => f.lines.total >= 20)
    .sort((a, b) => a.lines.pct - b.lines.pct || b.lines.total - a.lines.total)
    .slice(0, 10);
  if (lowest.length) {
    out.push('Least covered files (20+ lines):');
    out.push('');
    out.push('| File | Lines covered | % |');
    out.push('| --- | ---: | ---: |');
    for (const f of lowest) out.push(`| \`${f.file}\` | ${f.lines.covered}/${f.lines.total} | ${pct(f.lines.pct)} |`);
    out.push('');
  }
  out.push('</details>');
  out.push('');
}

const markdown = out.join('\n') + '\n';
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
else process.stdout.write(markdown);
