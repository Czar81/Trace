// Writes the Playwright run to the GitHub job summary ($GITHUB_STEP_SUMMARY),
// or to stdout when run locally. Reads e2e-results.json from the json reporter.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'e2e-results.json';
const stripAnsi = s => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');
const cell = s => String(s).replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
const html = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const seconds = ms => `${(ms / 1000).toFixed(1)} s`;

const out = [];
if (!existsSync(file)) {
  out.push('## E2E did not produce results');
  out.push('');
  out.push(`No \`${file}\` was found. The web build or the browser install probably failed, see the job log.`);
} else {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const rows = [];
  const walk = (suite, path) => {
    const here = suite.title && !suite.title.endsWith('.ts') ? [...path, suite.title] : path;
    const specFile = suite.file ?? path[0];
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const results = test.results ?? [];
        const last = results[results.length - 1];
        rows.push({
          file: spec.file ?? specFile,
          title: [...here, spec.title].join(' › '),
          project: test.projectName,
          status: test.status, // expected | unexpected | flaky | skipped
          retries: Math.max(0, results.length - 1),
          duration: results.reduce((sum, r) => sum + (r.duration ?? 0), 0),
          error: stripAnsi(last?.error?.message ?? last?.errors?.[0]?.message ?? ''),
          stack: stripAnsi(last?.error?.stack ?? ''),
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, here);
  };
  for (const suite of report.suites ?? []) walk(suite, []);

  const s = report.stats ?? {};
  const failed = s.unexpected ?? rows.filter(r => r.status === 'unexpected').length;
  const flaky = s.flaky ?? rows.filter(r => r.status === 'flaky').length;
  const skipped = s.skipped ?? rows.filter(r => r.status === 'skipped').length;
  const passed = s.expected ?? rows.filter(r => r.status === 'expected').length;
  const label = { expected: 'Passed', unexpected: '**Failed**', flaky: 'Flaky', skipped: 'Skipped' };

  const sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);
  out.push(`## E2E ${failed ? 'failed' : 'passed'}${sha ? ` (${sha})` : ''}`);
  out.push('');
  out.push('| Passed | Failed | Flaky | Skipped | Time |');
  out.push('| ---: | ---: | ---: | ---: | ---: |');
  out.push(`| ${passed} | ${failed} | ${flaky} | ${skipped} | ${seconds(s.duration ?? 0)} |`);
  out.push('');

  const problems = rows.filter(r => r.status === 'unexpected' || r.status === 'flaky');
  if (problems.length) {
    out.push('### Failed or flaky');
    out.push('');
    for (const r of problems) {
      const firstLine = r.error.split('\n').map(l => l.trim()).find(Boolean) ?? '';
      out.push(`<details><summary>${html(label[r.status].replaceAll('*', ''))}: ${html(r.title)} (${html(r.file)})</summary>`);
      out.push('');
      out.push('```');
      out.push((r.stack || r.error || firstLine).split('\n').filter(l => !l.includes('node_modules/')).slice(0, 30).join('\n'));
      out.push('```');
      out.push('');
      out.push('</details>');
      out.push('');
    }
    if (process.env.GITHUB_RUN_ID) {
      const run = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
      out.push(`Screenshots and traces are in the \`playwright-report\` artifact of [this run](${run}).`);
      out.push('');
    }
  }

  out.push('| File | Test | Result | Retries | Time |');
  out.push('| --- | --- | --- | ---: | ---: |');
  for (const r of rows) {
    out.push(`| \`${cell(r.file)}\` | ${cell(r.title)} | ${label[r.status] ?? r.status} | ${r.retries} | ${seconds(r.duration)} |`);
  }
  out.push('');

  if (report.errors?.length) {
    out.push('### Errors outside tests');
    out.push('');
    out.push('```');
    out.push(report.errors.map(e => stripAnsi(e.message)).join('\n\n').split('\n').slice(0, 40).join('\n'));
    out.push('```');
    out.push('');
  }
}

const markdown = out.join('\n') + '\n';
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
else process.stdout.write(markdown);
