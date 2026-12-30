import { execFileSync } from 'node:child_process';
import { inflateSync } from 'node:zlib';
import { paintPlan } from '../src/paint.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { BoxGeometry, Mesh, MeshStandardMaterial, DataTexture } from 'three';
import sharp from 'sharp';
import { builder, makeCase } from '../examples/case.js';
import { loadModel, snapshot, timeline } from '../src/model.js';
import { raster } from '../src/raster.js';
import { plan } from '../src/plan.js';
import { bake } from '../src/bake.js';
import { readPack } from '../src/pack.js';
import { library, verify } from '../src/library.js';

async function working(t) {
  const root = await mkdtemp(join(tmpdir(), 'sprite-poses-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
async function webp(t, fallback, malformed = false) {
  const { json: g, attribute, view, finish } = builder();
  const cube = new BoxGeometry(0.5, 0.5, 0.5);
  const pixel = (color) => sharp(Buffer.from(color), { raw: { width: 1, height: 1, channels: 4 } });
  const bytes = await pixel([22, 123, 94, 255]).webp({ lossless: true }).toBuffer();
  g.images = [{ mimeType: 'image/webp', bufferView: view(bytes) }];
  g.textures = [{ extensions: { EXT_texture_webp: { source: malformed ? 99 : 0 } } }];
  g.extensionsUsed = ['EXT_texture_webp'];
  if (fallback) {
    g.images.push({
      mimeType: 'image/png',
      bufferView: view(await pixel([234, 0, 32, 255]).png().toBuffer()),
    });
    g.textures[0].source = 1;
  } else g.extensionsRequired = g.extensionsUsed;
  g.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
  const attributes = {
    POSITION: attribute(cube.attributes.position.array, 'VEC3', {
      min: [-0.25, -0.25, -0.25],
      max: [0.25, 0.25, 0.25],
    }),
    NORMAL: attribute(cube.attributes.normal.array, 'VEC3'),
    TEXCOORD_0: attribute(cube.attributes.uv.array, 'VEC2'),
  };
  g.meshes = [
    { primitives: [{ attributes, indices: attribute(cube.index.array, 'SCALAR'), material: 0 }] },
  ];
  g.nodes = [{ mesh: 0 }];
  g.scenes[0].nodes = [0];
  const file = join(await working(t), 'test.glb');
  await writeFile(file, finish());
  return loadModel(file);
}

test('an embedded WebP master works without a browser, including optional fallback', async (t) => {
  for (const fallback of [true, false]) {
    const m = await webp(t, fallback);
    assert.deepEqual([...m.meshes[0].material.map.image.data], [22, 123, 94, 255]);
  }
  await assert.rejects(webp(t, false, true), /WebP source/);
});

const poses = [
  { at: 0, holdMs: 120 },
  { at: 0.21, holdMs: 70 },
  { at: 0.8, holdMs: 180 },
  { at: 1, holdMs: 100 },
];
const config = { clip: 0, poses, samples: 1, pivot: [48, 71] };
function delays(bytes) {
  const list = [];
  for (let i = 8; i < bytes.length; i += 12 + bytes.readUInt32BE(i)) {
    if (bytes.toString('ascii', i + 4, i + 8) === 'fcTL')
      list.push((1000 * bytes.readUInt16BE(i + 28)) / bytes.readUInt16BE(i + 30));
  }
  return list;
}
test('an animator can select exact source poses independently of holds throughout the library', async (t) => {
  const root = await working(t);
  const src = join(root, 'case.glb'),
    dir = join(root, 'take');
  await writeFile(src, await makeCase());
  const m = await bake(src, dir, config, { spriteMotion: true });
  assert.equal(m.rows, 4);
  assert.deepEqual(m.animation.sourceTimes, [0, 0.21, 0.8, 1]);
  assert.deepEqual(m.animation.times, [0, 0.12, 0.19, 0.37]);
  assert.equal(m.animation.duration, 0.47);
  const project = JSON.parse(await readFile(join(dir, 'sprite-motion.project.json')));
  for (const c of project.characters) {
    const png = Buffer.from(c.sprite.src.split(',')[1], 'base64');
    assert.deepEqual(delays(png), [120, 70, 180, 100]);
  }
  const { data } = await readPack(dir);
  assert.equal(data.duration, 0.47);
  const recipe = join(root, 'recipe.json');
  await writeFile(
    recipe,
    JSON.stringify({
      assets: [
        {
          id: 'case',
          source: 'case.glb',
          plan: { samples: 1, pivot: [48, 71] },
          motions: [{ id: 'keys', clip: 0, poses, loop: true }],
        },
      ],
    }),
  );
  const lib = join(root, 'lib');
  assert.equal((await library(recipe, lib)).baked, 1);
  assert.deepEqual(await verify(lib), { verified: 1 });
  m.animation.sourceTimes[2] = 0.9;
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(m));
  await assert.rejects(readPack(dir), /timing/);
});
test('invalid pose plans fail before rendering', async (t) => {
  for (const bad of [
    [],
    null,
    [null, null],
    [poses[0]],
    [poses[1], { at: 1, holdMs: 0 }],
    [{ ...poses[0], other: 1 }, poses[2]],
    [{ at: -1, holdMs: 10 }, poses[3]],
    [{ at: 0, holdMs: 65536 }, poses[3]],
  ])
    assert.throws(() => plan({ ...config, poses: bad }), /pose/i);
  assert.throws(() => plan({ ...config, frames: 3 }), /pose/i);
  assert.throws(() => plan({ poses }), /pose/i);
  const root = await working(t),
    file = join(root, 'case.glb');
  await writeFile(file, await makeCase());
  const model = await loadModel(file);
  assert.throws(
    () => timeline(model, plan({ ...config, poses: [...poses, { at: 2, holdMs: 3 }] })),
    /duration/,
  );
});
test('mapped normals use the supplied tangent basis and leave geometry and albedo alone', () => {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  geometry.computeTangents();
  const material = new MeshStandardMaterial();
  material.normalMap = new DataTexture(new Uint8Array([255, 128, 128, 255]), 1, 1);
  const mesh = new Mesh(geometry, material);
  const base = { elevation: 0, pivot: [48, 48], samples: 1 };
  const sample = () =>
    raster([snapshot(mesh, true)], plan({ ...base, normalMaps: true }), 0, {
      min: Infinity,
      max: -Infinity,
    }).output;
  const raw = raster([snapshot(mesh, true)], plan(base), 0, {
    min: Infinity,
    max: -Infinity,
  }).output;
  const mapped = sample(),
    i = 4 * (48 * 96 + 48);
  assert.ok(mapped.normal[i] > 250 && mapped.normal[i + 2] < 135);
  assert.ok(!raw.lit.equals(mapped.lit));
  for (const key of ['albedo', 'mask', 'depth']) assert.deepEqual(raw[key], mapped[key]);
  material.normalScale.set(0, 0);
  assert.deepEqual(sample().normal, raw.normal);
  geometry.deleteAttribute('tangent');
  assert.throws(sample, /tangent/i);
});

test('paint survives re-timing and export but cannot silently move to a different frame', async (t) => {
  const root = await working(t);
  const dir = join(root, 'raw'),
    src = join(root, 'case.glb'),
    file = join(root, 'edited.png');
  await writeFile(src, await makeCase());
  const m = await bake(src, dir, config);
  const raw = await sharp(join(dir, 'lit.png')).raw().toBuffer({ resolveWithObject: true });
  const { width, height } = raw.info;
  const edit = Buffer.from(raw.data);
  const save = () =>
    sharp(edit, { raw: { width, height, channels: 4 } })
      .png()
      .toFile(file);
  // Edit one pixel in row two, right-facing column. Keep all other frames intact.
  const size = m.tileSize;
  let x = 6 * size,
    y = size;
  while (!edit[(width * y + x) * 4 + 3] && y < 2 * size) {
    if (++x === 7 * size) {
      y++;
      x = 6 * size;
    }
  }
  assert.ok(y < 2 * size);
  const index = 4 * (width * y + x);
  edit.write('19dc7a', index, 3, 'hex');
  await save();
  const cfg = JSON.parse(
    execFileSync(process.execPath, ['src/cli.js', 'paint', dir, '--sheet', file]),
  );
  assert.deepEqual(cfg.paint.pixels, [[x, y, '19dc7a']]);
  const target = join(root, 'finished');
  cfg.poses[1].holdMs = 220;
  const painted = await bake(src, target, cfg, { spriteMotion: true });
  await readPack(target);
  for (const name of ['normal', 'albedo', 'depth', 'mask', 'turnaround', 'review'])
    assert.equal(m.files[name + '.png'], painted.files[name + '.png']);
  assert.ok(edit.equals(await sharp(join(target, 'lit.png')).raw().toBuffer()));
  const project = JSON.parse(await readFile(join(target, 'sprite-motion.project.json')));
  const img = Buffer.from(project.characters[6].sprite.src.split(',')[1], 'base64');
  const chunk = img.indexOf('fdAT');
  const data = inflateSync(img.subarray(chunk + 8, chunk + 4 + img.readUInt32BE(chunk - 4)));
  const i = (y % size) * (size * 4 + 1) + 1 + 4 * (x % size);
  assert.equal(data.toString('hex', i, i + 3), '19dc7a');
  assert.deepEqual(delays(img), [120, 220, 180, 100]);
  await assert.rejects(paintPlan(target, file), /clean pack/);
  await assert.rejects(bake(src, join(root, 'stale'), { ...cfg, front: 10 }), /Stale paint/);
  const bad = join(root, 'bad');
  await assert.rejects(
    bake(src, bad, { ...cfg, paint: { ...cfg.paint, pixels: [[0, 0, 'ffffff']] } }),
    /transparent/,
  );
  await assert.rejects(readFile(join(bad, 'manifest.json')), /ENOENT/);
  await assert.rejects(paintPlan(dir, join(dir, 'lit.png')), /No visible/);
  await assert.rejects(paintPlan(dir, join(dir, 'review.png')), /dimensions/);
  edit[index + 3] = 0;
  await save();
  await assert.rejects(paintPlan(dir, file), /alpha/);
  for (const pixels of [
    [[x, y, 'ABCDEF']],
    [[x, y]],
    [
      [x, y, 'aabbcc'],
      [x, y, 'abcdef'],
    ],
    [[width, y, '001122']],
    [],
  ])
    assert.throws(() => plan({ ...cfg, paint: { ...cfg.paint, pixels } }), /paint/);
});

test('camera lights change only the lit plate and preserve legacy defaults', async (t) => {
  const root = await working(t),
    src = join(root, 'model.glb');
  await writeFile(src, await makeCase());
  const bakeWith = (name, lighting) =>
    bake(src, join(root, name), { pivot: [48, 71], samples: 1, lighting });
  const legacy = await bakeWith('default');
  const same = await bakeWith('manual', { fill: 0.31, key: 0.86, ev: 0 });
  const lit = await bakeWith('custom', { ev: 1.75, fill: 0.55, key: 0.9, direction: [-4, 2, 7] });
  assert.deepEqual(legacy.files, same.files);
  for (const layer of ['albedo', 'mask', 'normal', 'depth'])
    assert.equal(legacy.files[layer + '.png'], lit.files[layer + '.png']);
  assert.notEqual(legacy.files['lit.png'], lit.files['lit.png']);
  for (const lighting of [
    { direction: [0, 0, 0] },
    { ev: 10 },
    { gain: 3 },
    { key: null },
    { direction: [1, NaN, 1] },
  ])
    assert.throws(() => plan({ lighting }), /light/i);
  assert.throws(() => plan({ normalMaps: 'yes' }), /boolean/);
});

test('the normal map follows the tangent sign and reflected transforms', () => {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  geometry.computeTangents();
  const mat = new MeshStandardMaterial();
  mat.normalMap = new DataTexture(new Uint8Array([128, 255, 128, 255]), 1, 1);
  const mesh = new Mesh(geometry, mat);
  const sample = () =>
    raster(
      [snapshot(mesh, true)],
      plan({ normalMaps: true, samples: 1, elevation: 0, pivot: [48, 48] }),
      0,
      { min: Infinity, max: -Infinity },
    ).output.normal[4 * (48 * 96 + 48) + 1];
  assert.ok(sample() > 250);
  mesh.scale.x = -1;
  mesh.updateMatrixWorld();
  assert.ok(sample() > 250);
  const tangent = geometry.attributes.tangent;
  for (let i = 0; i < tangent.count; i++) tangent.setW(i, -1);
  assert.ok(sample() < 5);
  tangent.setW(0, 0);
  assert.throws(() => sample(), /handedness/);
});

test('changing exposure preserves vertex tint and alpha masks, including a fully masked view', () => {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  const attribute = geometry.attributes.normal.clone();
  for (let i = 0; i < attribute.count; i++) attribute.setXYZ(i, 0.1, 0.7, 0.3);
  geometry.setAttribute('color', attribute);
  const mat = new MeshStandardMaterial({ vertexColors: true, alphaTest: 0.5 });
  const mesh = new Mesh(geometry, mat);
  const cfg = plan({ lighting: { ev: 1.5 }, elevation: 0, pivot: [48, 48], samples: 1 });
  const render = () => raster([snapshot(mesh)], cfg, 0, { min: Infinity, max: -Infinity }).output;
  const { albedo } = render(),
    i = 4 * (48 * 96 + 48);
  assert.ok(albedo[i] < albedo[i + 2] && albedo[i + 2] < albedo[i + 1]);
  mat.opacity = 0.2;
  assert.throws(render, /Empty silhouette/);
});

test('a pose may repeat, reverse or use a rounded float32 endpoint, with distinct exposures', async (t) => {
  const root = await working(t);
  const src = join(root, 'case.glb');
  await writeFile(src, await makeCase());
  const model = await loadModel(src);
  const settings = plan({
    ...config,
    poses: [
      { at: 1.00000001, holdMs: 65535 },
      { at: 0.2, holdMs: 1 },
      { at: 1, holdMs: 100 },
    ],
  });
  const clock = timeline(model, settings);
  assert.deepEqual(clock.sourceTimes, [1, 0.2, 1]);
  assert.deepEqual(clock.times, [0, 65.535, 65.536]);
  const dst = join(root, 'reverse');
  const pack = await bake(src, dst, settings, { spriteMotion: true });
  const { data } = await readPack(dst);
  assert.equal(data.duration, 65.636);
  const png = await readFile(join(dst, 'motion', 'left.png'));
  assert.deepEqual(delays(png), [65535, 1, 100]);
  const size = pack.tileSize;
  const rows = await sharp(join(dst, 'lit.png')).raw().toBuffer();
  const n = 8 * size * size * 4;
  assert.ok(rows.subarray(0, n).equals(rows.subarray(2 * n, 3 * n)));
  assert.ok(!rows.subarray(0, n).equals(rows.subarray(n, 2 * n)));
});
