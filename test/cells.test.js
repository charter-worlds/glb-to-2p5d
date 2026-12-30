import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { makeCase } from '../examples/case.js';
import { bake } from '../src/bake.js';
import { readPack } from '../src/pack.js';
import { directions, plan } from '../src/plan.js';
import { visitCells } from '../src/cells.js';
import { paintPlan } from '../src/paint.js';

test('a keyed pixel drawing binds to one view and frame with exact palette, alpha and source guard', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'paint-cells-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const file = join(dir, 'model.glb'),
    clean = join(dir, 'clean'),
    output = join(dir, 'finish'),
    cells = join(dir, 'cells.json');
  await writeFile(file, await makeCase());
  const m = await bake(file, clean, { clip: 0, frames: 2, pivot: [48, 71] });
  const before = await sharp(join(clean, 'lit.png')).raw().toBuffer();
  const w = 8 * m.tileSize;
  const offset = (x, y) => 4 * ((96 + y) * w + 96 + x);
  let x = 0,
    y = 0;
  outer: for (y = 0; y < 94; y++)
    for (x = 0; x < 94; x++)
      if (before[offset(x, y) + 3] && before[offset(x + 1, y + 1) + 3]) break outer;
  assert.ok(y < 94);
  const cell = { view: 'front_left', frame: 2, x, y, rows: ['k.', '.v'] };
  const art = { lit: m.files['lit.png'], palette: { k: '13131F', v: 'f0ccac' }, cells: [cell] };
  await writeFile(cells, JSON.stringify(art));
  const config = JSON.parse(
    execFileSync(process.execPath, ['src/cli.js', 'paint', clean, '--cells', cells]),
  );
  assert.deepEqual(config.paint.cells, art.cells);
  assert.deepEqual(config.paint.palette, art.palette);
  const product = await bake(file, output, config, { spriteMotion: true });
  const after = await sharp(join(output, 'lit.png')).raw().toBuffer();
  before.write('13131f', offset(x, y), 3, 'hex');
  before.write('f0ccac', offset(x + 1, y + 1), 3, 'hex');
  assert.ok(before.equals(after));
  for (const name of ['albedo', 'normal', 'depth', 'mask', 'turnaround'])
    assert.equal(m.files[name + '.png'], product.files[name + '.png']);
  await readPack(output);
  await assert.rejects(bake(file, join(dir, 'stale'), { ...config, front: 15 }), /Stale paint/);
  for (const [change, error] of [
    [{ lit: 'old' }, /sheet/],
    [{ other: 1 }, /Unknown/],
    [{ cells: [{ ...cell, rows: ['.'] }] }, /Empty/],
    [{ palette: { k: 'xyz' } }, /palette/],
    [{ cells: [cell, cell] }, /overlap/],
    [{ cells: [{ ...cell, x: 0, y: 0 }] }, /transparent/],
    [{ cells: [] }, /cells/],
    ...[
      { frame: 0 },
      { frame: 3 },
      { x: -1 },
      { y: 95 },
      { view: 'wrong' },
      { rows: ['k', null] },
      { rows: [] },
      { rows: ['?'] },
      { rogue: 2 },
    ].map((change) => [{ cells: [{ ...cell, ...change }] }, /cell|palette/]),
  ]) {
    await assert.rejects(paintPlan(clean, null, { ...art, ...change }), error);
  }
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        ['src/cli.js', 'paint', clean, '--cells', cells, '--sheet', cells],
        { stdio: 'pipe' },
      ),
    /Choose/,
  );
});

test('palette drawings can exceed a sparse edit list and still obey the sheet budget', () => {
  const patch = { view: 'right', frame: 1, x: 0, y: 0, rows: Array(256).fill('x'.repeat(257)) };
  const paint = { base: 'a'.repeat(64), cells: [patch], palette: { x: 'BBBBBB' } };
  const p = plan({ size: 288, paint });
  let count = 0;
  visitCells(paint, p, directions, () => count++);
  assert.equal(count, 65792);
  assert.ok(JSON.stringify(paint).length < 70000);
  const empty = { ...patch, rows: Array(256).fill('.'.repeat(256)) };
  assert.throws(
    () => plan({ size: 288, paint: { ...paint, cells: Array(129).fill(empty) } }),
    /8 megapixel/,
  );
  assert.throws(() => plan({ size: 288, paint: { ...paint, pixels: [] } }), /drawing cells/);
  assert.throws(() => plan({ size: 288, paint: { ...paint, base: 'unbound' } }), /signature/);
});
