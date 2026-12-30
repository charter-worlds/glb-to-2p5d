import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateSync } from 'node:zlib';
import sharp from 'sharp';
import { makeCase } from '../examples/case.js';
import { hash } from '../src/model.js';
import { bake } from '../src/bake.js';
import { motionFiles } from '../src/sprite-motion.js';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'motion-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const model = join(dir, 'case.glb');
  await writeFile(model, await makeCase());
  return { model, dir, out: join(dir, 'pack') };
}

// Read the APNG stream independently. Reconstruct each unfiltered RGBA row,
// including transparent pixels that replace the previous silhouette.
function frames(bytes, size, count, loop) {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const result = [];
  let next = 0;
  const kinds = [];
  for (let pos = 8; pos < bytes.length;) {
    const length = bytes.readUInt32BE(pos);
    const chunk = bytes.subarray(pos + 4, pos + 8 + length);
    const type = chunk.toString('ascii', 0, 4);
    const data = chunk.subarray(4);
    assert.equal(crc32(chunk), bytes.readUInt32BE(pos + 8 + length));
    pos += 12 + length;
    kinds.push(type);
    if (type === 'acTL') {
      assert.equal(data.readUInt32BE(0), count);
      assert.equal(data.readUInt32BE(4), loop ? 0 : 1);
    }
    if (type === 'fcTL' || type === 'fdAT') assert.equal(data.readUInt32BE(0), next++);
    if (type === 'fcTL') {
      assert.equal(data.readUInt32BE(4), size);
      assert.equal(data.readUInt32BE(8), size);
      assert.equal(data.readUInt16BE(24), 0);
      result.push({ delay: data.readUInt16BE(20) / data.readUInt16BE(22) });
    }
    if (type === 'IDAT' || type === 'fdAT') {
      const raw = inflateSync(type === 'IDAT' ? data : data.subarray(4));
      const pitch = 4 * size + 1;
      assert.equal(raw.length, size * pitch);
      result.at(-1).pixels = Buffer.concat(Array.from({ length: size }, (_, y) => {
        assert.equal(raw[y * pitch], 0);
        return raw.subarray(y * pitch + 1, (y + 1) * pitch);
      }));
    }
  }
  assert.deepEqual(kinds.slice(0, 5), ['IHDR', 'sRGB', 'acTL', 'fcTL', 'IDAT']);
  assert.equal(kinds.at(-1), 'IEND');
  assert.equal(result.length, count);
  return result;
}

test('Sprite Motion project and all PNG frames match the baked clip at its original pivot', async (t) => {
  const { model, dir, out } = await fixture(t);
  const config = join(dir, 'plan.json');
  await writeFile(config, JSON.stringify({
    clip: 'Unlatch', frames: 8, loop: true, pivot: [44, 71], samples: 1,
  }));
  execFileSync(process.execPath, ['src/cli.js', 'bake', model, '--out', out,
    '--plan', config, '--sprite-motion'], { stdio: 'pipe' });
  const get = file => readFile(join(out, file));
  const manifest = JSON.parse(await get('manifest.json'));
  const json = await get('sprite-motion.project.json');
  const project = JSON.parse(json);
  assert.equal(project.format, 'sprite-motion.project');
  assert.equal(project.version, 3);
  assert.equal(project.activeChar, project.characters[0].id);
  assert.equal(new Set(project.characters.map(c => c.id)).size, 8);
  assert.equal(manifest.files['sprite-motion.project.json'], hash(json));
  const sheet = await sharp(await get('lit.png')).raw().toBuffer();
  const { tileSize: n, plan: { pixelsPerMeter: ppm } } = manifest;
  for (const [x, name] of manifest.columns.entries()) {
    const { sprite, skeleton } = project.characters[x];
    assert.equal(skeleton, null);
    assert.equal(sprite.aspect, 1);
    assert.equal(sprite.height, n / ppm);
    assert.equal(sprite.cx, (n / 2 - 44) / ppm);
    assert.equal(sprite.cz, (71 - n / 2) / ppm);
    const file = 'motion/' + name + '.png';
    const bytes = await get(file);
    assert.equal(sprite.src, 'data:image/png;base64,' + bytes.toString('base64'));
    assert.equal(manifest.files[file], hash(bytes));
    const poses = frames(bytes, n, 8, true);
    for (const [row, { pixels, delay }] of poses.entries()) {
      assert.equal(delay, 1 / 8);
      for (let y = 0; y < n; y++) {
        const start = ((row * n + y) * 8 + x) * n * 4;
        assert.ok(sheet.subarray(start, start + n * 4).equals(pixels.subarray(y * n * 4, (y + 1) * n * 4)));
      }
    }
    assert(!poses[0].pixels.equals(poses[4].pixels));
  }
});

test('one-shot Sprite Motion output reaches the final pose once and holds', async t => {
  const { model, out } = await fixture(t);
  await bake(model, out, { clip: 0, frames: 5, pivot: [48, 71], samples: 1 }, { spriteMotion: true });
  const bytes = await readFile(join(out, 'motion/front.png'));
  const poses = frames(bytes, 96, 5, false);
  assert.equal(poses.slice(0, -1).reduce((s, f) => s + f.delay, 0), 1);
  assert.equal(poses[4].delay, 0);
  // Unlatch closes again at t=1. A loop would have omitted that final pose.
  assert(!poses[3].pixels.equals(poses[4].pixels));
  assert.deepEqual(poses[0].pixels, poses[4].pixels);
});

test('reject unrepresentable intervals instead of writing a corrupt PNG delay', () => {
  for (const duration of [1e-7, 70000]) {
    const options = { size: 96, pivot: [48, 84], pixelsPerMeter: 40 };
    const animation = { duration, times: [0, duration], loop: false };
    assert.throws(() => motionFiles([], options, animation).next(), /timing limits/);
  }
});

test('a motion request needs multiple samples and a normal bake stays unchanged', async t => {
  const { dir, out, model } = await fixture(t);
  const plan = { pivot: [48, 71], samples: 1 };
  await assert.rejects(() => bake(model, out, plan, { spriteMotion: true }), /clip.*frames/);
  await assert.rejects(() => bake(model, out, { ...plan, clip: 0 }, { spriteMotion: true }), /clip.*frames/);
  assert.deepEqual(await readdir(dir), ['case.glb']);
  const manifest = await bake(model, out, plan);
  assert(!('sprite-motion.project.json' in manifest.files));
  assert(!(await readdir(out)).includes('motion'));
});
