// Generate the badge and a readable, path-free report from this build's Node LCOV.
import { readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';

const files = new Map();
for (const record of readFileSync('coverage.lcov', 'utf8').split('end_of_record')) {
  const file = /^SF:(?:.*[/\\])?(src[/\\][\w-]+\.js)\s*$/m.exec(record)?.[1]?.replaceAll('\\', '/');
  if (!file) continue;
  const lines = new Map();
  for (const [, line, hits] of record.matchAll(/^DA:(\d+),(\d+)/gm)) lines.set(Number(line), Number(hits));
  assert(lines.size > 0, 'Missing line data for ' + file);
  files.set(file, lines);
}
assert(files.has('src/plan.js') && files.has('src/raster.js'), 'Missing renderer coverage');
const results = [];
// Do not round a partial result up to a perfect badge.
const ratio = (hit, total) => hit === total ? '100%' : Math.min(99.99, 100 * hit / total).toFixed(2) + '%';
assert.equal(ratio(5024, 5026), '99.96%');
assert.equal(ratio(1, 1), '100%');
let total = 0, hit = 0;
for (const [name, lines] of [...files].sort()) {
  const covered = [...lines.values()].filter(count => count > 0).length;
  total += lines.size;
  hit += covered;
  results.push([name, covered, lines.size, ratio(covered, lines.size)]);
}
const percent = ratio(hit, total);
results.push(['Total', hit, total, percent]);
const summary = ['| File | Covered | Lines | Coverage |', '|---|---:|---:|---:|',
  ...results.map(row => '| ' + row.join(' | ') + ' |')].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');

const base = process.env.PR_BASE;
if (base) {
  assert(/^[a-f0-9]{40}$/.test(base));
  let changed = 0, covered = 0;
  for (const [file, lines] of files) {
    const diff = execFileSync('git', ['diff', '--unified=0', base, 'HEAD', '--', file], { encoding: 'utf8' });
    for (const [, start, length] of diff.matchAll(/^@@ .*?\+(\d+)(?:,(\d+))? @@/gm)) {
      for (let n = Number(start); n < Number(start) + Number(length ?? 1); n++) {
        if (!lines.has(n)) continue;
        changed++;
        if (lines.get(n)) covered++;
      }
    }
  }
  console.log('Source patch coverage', covered, 'of', changed);
  assert(covered >= changed * 0.9, 'Source patch coverage below 90%');
}

mkdirSync('site/dist/coverage', { recursive: true });
writeFileSync('site/dist/coverage/index.html', `<!doctype html><html lang="en">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Line coverage · glb-to-2p5d</title>
<style>body{background:#10222b;color:#f1faf9;font:1rem system-ui;max-width:44rem;margin:8vh auto;padding:1rem}a{color:#9de5ce}table{width:100%;border-collapse:collapse}th,td{padding:.6em .2em;text-align:right;border-bottom:1px solid #53646c}td:first-child,th:first-child{text-align:left}</style>
<a href="../">← glb-to-2p5d</a><h1>Line coverage</h1><p>Node.js test runner · Source files · Linux</p>
<table><thead><tr><th>File</th><th>Covered</th><th>Lines</th><th>Percent</th></tr></thead>
<tbody>${results.map(row => '<tr><td>' + row.join('</td><td>') + '</td></tr>').join('')}</tbody></table></html>`);
writeFileSync('site/dist/coverage.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="20" role="img" aria-label="Line coverage ${percent}">
<rect width="128" height="20" rx="3" fill="#344651"/><path fill="#237264" d="M76 0h49q3 0 3 3v14q0 3-3 3H76z"/>
<g fill="#fff" text-anchor="middle" font-family="Verdana,sans-serif" font-size="11"><text x="38" y="14">coverage</text><text x="102" y="14">${percent}</text></g></svg>`);
