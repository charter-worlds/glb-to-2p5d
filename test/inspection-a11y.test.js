import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..');

const offlineTools = [
  'src/viewer.html',
  'src/probe.html',
  'src/match.html',
  'src/rehearsal.html',
  'src/rig-view.html',
];

test('probe.html silences dynamic angle <output> nodes and guards pinNote updates during playback ticks', async () => {
  const html = await readFile(join(rootDir, 'src/probe.html'), 'utf8');

  // Dynamic per-angle <output> elements updated on every frame in showTrack() must have aria-live="off"
  assert.match(
    html,
    /const angleOut = document\.createElement\('output'\);\s*angleOut\.setAttribute\('aria-live', 'off'\);/,
    'src/probe.html must set aria-live="off" on dynamically created #angles <output> nodes',
  );

  // Static tick-updated <output> elements must keep aria-live="off"
  for (const id of ['sourceTime', 'count', 'pinStats', 'window', 'readout']) {
    assert.ok(
      html.includes(`id="${id}" aria-live="off"`),
      `src/probe.html <output id="${id}"> must have aria-live="off"`,
    );
  }

  // drawPin() must not rewrite #pinNote textContent redundantly on every animation frame
  assert.ok(
    html.includes("if ($('pinNote').textContent !== noteText) $('pinNote').textContent = noteText;"),
    'src/probe.html drawPin() must guard #pinNote textContent updates during animation ticks',
  );
});

test('probe.html provides keyboard equivalents for canvas magnification and surface pinning', async () => {
  const html = await readFile(join(rootDir, 'src/probe.html'), 'utf8');

  for (const id of ['source', 'sample', 'difference']) {
    assert.ok(
      html.includes(`id="${id}" tabindex="0"`),
      `src/probe.html <canvas id="${id}"> must be keyboard focusable`,
    );
  }
  assert.match(html, /canvas\.onkeydown\s*=/, 'src/probe.html must bind keyboard handlers on canvases');
  assert.ok(html.includes("e.key === 'Enter' || e.key === ' '"));
  assert.ok(html.includes("if (canvas.id === 'sample' && $('pinMode').checked) pick(cursorX, cursorY);"));
});

test('offline inspection tools and CaseViewer avoid CSS slider order overrides, keep explanatory text visible, reflow at 320px, and silence tick outputs', async () => {
  for (const rel of offlineTools) {
    const html = await readFile(join(rootDir, rel), 'utf8');
    assert.doesNotMatch(
      html,
      /(?:^|[\s;{])order:\s*-?\d+/,
      `${rel} must not use CSS order to reorder timeline controls out of DOM focus order`,
    );
    assert.ok(html.includes('aria-live="off"'), `${rel} must silence tick-updated <output> elements`);
  }

  const viewer = await readFile(join(rootDir, 'src/viewer.html'), 'utf8');
  assert.ok(viewer.includes('@media (max-width: 480px)'));
  assert.ok(viewer.includes('#panes.pair {\n        grid-template-columns: 1fr;') || viewer.includes('#panes.pair {\r\n        grid-template-columns: 1fr;'));

  const match = await readFile(join(rootDir, 'src/match.html'), 'utf8');
  assert.ok(match.includes('@media (max-width: 640px)'));

  const rehearsal = await readFile(join(rootDir, 'src/rehearsal.html'), 'utf8');
  assert.ok(rehearsal.includes('@media (max-width: 620px)'));
  assert.doesNotMatch(rehearsal, /footer small\s*\{\s*display:\s*none/i);

  const rig = await readFile(join(rootDir, 'src/rig-view.html'), 'utf8');
  assert.ok(rig.includes('@media(max-width:680px)'));
  assert.doesNotMatch(rig, /aside p\s*\{\s*display:\s*none/i);

  const caseViewer = await readFile(join(rootDir, 'site/src/components/CaseViewer.astro'), 'utf8');
  assert.ok(caseViewer.includes('<output for="pose" aria-live="off">'));
  assert.ok(caseViewer.includes('grid-template-columns:repeat(4,1fr)'));
});
