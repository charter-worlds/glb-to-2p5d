import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BoxGeometry } from 'three';
import { builder } from '../examples/case.js';
import { loadModel, shapeSampler, timeline, snapshot } from '../src/model.js';
import { plan } from '../src/plan.js';
import { render, bake } from '../src/bake.js';
import { execFileSync } from 'node:child_process';
import { probe } from '../src/probe.js';
import { paintPlan } from '../src/paint.js';
import { library, verify } from '../src/library.js';
import sharp from 'sharp';

async function save(t, bytes) {
  const dir = await mkdtemp(join(tmpdir(), 'rig-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'rig.glb');
  await writeFile(file, bytes);
  return file;
}
const settings = { samples: 1, size: 48, pivot: [24, 24], pixelsPerMeter: 24, elevation: 0 };
const close = { mesh: 'Face', target: 'Close', weight: 1 };
function actor({
  split = true,
  instance = false,
  cubic = false,
  unnamed = false,
  rig = false,
  duplicate = false,
} = {}) {
  const { json: g, attribute: a, finish } = builder();
  const box = new BoxGeometry(0.5, 0.5, 0.5),
    xyz = box.attributes.position.array;
  const attributes = {
    POSITION: a(xyz, 'VEC3', { min: [-0.25, -0.25, -0.25], max: [0.25, 0.25, 0.25] }),
    NORMAL: a(box.attributes.normal.array, 'VEC3'),
  };
  const indices = a(box.index.array, 'SCALAR');
  // Different materials, one logical expression. Target 1 supplies normals only.
  const prim = (amount, material) => ({
    attributes,
    indices,
    material,
    targets: [
      {
        POSITION: a(
          xyz.map((_, i) => (i % 3 === 1 ? amount : 0)),
          'VEC3',
          { min: [0, amount, 0], max: [0, amount, 0] },
        ),
      },
      {
        NORMAL: a(
          xyz.map((_, i) => (i % 3 === 2 ? 1 : 0)),
          'VEC3',
        ),
      },
    ],
  });
  g.materials = [{ name: 'a' }, { name: 'b' }];
  g.meshes = [
    {
      name: 'Parts',
      primitives: split ? [prim(0.25, 0), prim(0.5, 1)] : [prim(0.25, 0)],
      weights: [0.25, 0],
      extras: { targetNames: ['Close', duplicate ? 'Close' : 'Detail'] },
    },
  ];
  g.nodes = [{ mesh: 0, name: unnamed ? undefined : 'Face', weights: [0, 0] }];
  if (instance) g.nodes.push({ mesh: 0, name: 'Other' });
  g.scenes[0].nodes = g.nodes.map((_, i) => i);
  const input = a(new Float32Array([0, 1]), 'SCALAR', { min: [0], max: [1] });
  const values = cubic ? [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] : [0, 0, 1, -0.5];
  const output = a(new Float32Array(values), 'SCALAR');
  g.animations = [
    {
      name: 'Look',
      samplers: [{ input, output, interpolation: cubic ? 'CUBICSPLINE' : 'LINEAR' }],
      channels: [{ target: { node: instance ? 1 : 0, path: 'weights' }, sampler: 0 }],
    },
  ];
  if (rig) {
    g.nodes[0].skin = 0;
    g.nodes[0].translation = [10, 0, 0];
    g.nodes.push({ name: 'Pivot' });
    g.scenes[0].nodes.push(1);
    g.skins = [{ joints: [1] }];
    const count = xyz.length / 3;
    attributes.JOINTS_0 = a(new Uint16Array(count * 4), 'VEC4');
    attributes.WEIGHTS_0 = a(
      new Float32Array(count * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
      'VEC4',
    );
    const q = Math.SQRT1_2;
    g.animations[0].samplers.push({
      input,
      output: a(new Float32Array([0, 0, 0, 1, 0, 0, q, q]), 'VEC4'),
    });
    g.animations[0].channels.push({ target: { node: 1, path: 'rotation' }, sampler: 1 });
  }
  return finish();
}

test('one control covers every primitive of one instance, including signed animation on a second instance', async (t) => {
  const m = await loadModel(await save(t, actor({ instance: true })));
  assert.deepEqual(
    m.info.morphs.map((c) => [c.mesh, c.primitives]),
    [
      ['Face', 2],
      ['Other', 2],
    ],
  );
  assert.deepEqual(m.info.clips[0].morphTracks, [
    { mesh: 'Other', varying: ['Close', 'Detail'], minKey: -0.5, maxKey: 1 },
  ]);
  const take = shapeSampler(m.meshes, { morphs: [{ ...close, weight: 0.5 }] });
  const ys = () => m.meshes.map((obj) => take(obj).pos[1]);
  assert.deepEqual(ys(), [0.375, 0.5, 0.3125, 0.375]);
  const time = timeline(m, plan({ clip: 0, frames: 2 }));
  time.pose(1);
  assert.deepEqual(ys(), [0.375, 0.5, 0.5, 0.75]);
  assert.deepEqual(
    m.meshes.map((obj) => [...obj.morphTargetInfluences]),
    [
      [0, 0],
      [0, 0],
      [1, -0.5],
      [1, -0.5],
    ],
  );
  time.dispose();
  assert.deepEqual(ys(), [0.375, 0.5, 0.3125, 0.375]);
});

test('morph before skin, with a non-identity mesh node and a rotating joint', async (t) => {
  const file = await save(t, actor({ rig: true }));
  const m = await loadModel(file);
  assert.equal(m.info.joints, 1);
  const tm = timeline(m, plan({ clip: 0, frames: 3 }));
  for (const at of [1, 0.5, 0, 1]) {
    tm.pose(at);
    const take = shapeSampler(m.meshes, { morphs: [{ ...close, weight: 0.5 }] });
    for (const [i, part] of m.meshes.entries()) {
      const { pos } = take(part);
      const r = (at * Math.PI) / 2,
        y = 0.25 + (i + 1) * 0.125;
      assert(Math.abs(pos[0] - (0.25 * Math.cos(r) - y * Math.sin(r))) < 1e-6);
      assert(Math.abs(pos[1] - (0.25 * Math.sin(r) + y * Math.cos(r))) < 1e-6);
    }
  }
  tm.dispose();
  const checks = {
    source: m.info.sha256,
    vertices: [{ name: 'corner', part: 1, index: 0 }],
    pins: [{ name: 'skin', part: 1, triangle: 0, weights: [1, 0, 0] }],
    tracks: [{ kind: 'gap', name: 'check the corner', a: 'corner', b: 'skin' }],
  };
  const report = await probe(
    file,
    { ...settings, clip: 0, frames: 3, morphs: [{ ...close, weight: 0.5 }] },
    undefined,
    { checks },
  );
  const last = report.checks.frames.at(-1);
  assert.ok(report.checks.tracks[0].samples.every((s) => s.gap === 0));
  assert.deepEqual(last.skin.xyz, last.corner.xyz);
  assert(Math.abs(last.skin.xyz[0] + 0.5) < 1e-6);
  assert(Math.abs(last.skin.xyz[1] - 0.25) < 1e-6);
});

test('duplicate control names are ambiguous', async (t) => {
  await assert.rejects(
    loadModel(await save(t, actor({ duplicate: true }))),
    /duplicate morph names/i,
  );
});

test('probe separates projected movement, quantization and the actual pixels on each row', async (t) => {
  const file = await save(t, actor({ rig: true }));
  const options = join(file, '..', 'probe.json');
  const poses = [
    { at: 0, holdMs: 100 },
    { at: 0, holdMs: 120, morphs: [close] },
    { at: 0, holdMs: 100, morphs: [{ ...close, weight: 0.0001 }] },
  ];
  await writeFile(options, JSON.stringify({ ...settings, clip: 0, poses }));
  const result = JSON.parse(
    execFileSync(process.execPath, ['src/cli.js', 'probe', file, '--plan', options], {
      encoding: 'utf8',
    }),
  );
  assert.equal(result.rows.length, 3);
  const [a, b, c] = result.rows;
  assert.equal(a.movedVertices, 0);
  assert.equal(a.views.front.changedPixels, 0);
  assert.equal(b.sourceSeconds, 0);
  assert.equal(b.maxMetres, 0.5);
  assert.equal(b.movedVertices, 48);
  assert.equal(b.views.front.maxPixels, 12);
  assert(b.views.front.changedPixels > 0);
  assert(b.views.front.coverageChanges > 0);
  assert.equal(b.views.front.peakByteDelta, 255);
  assert.equal(b.views.front.peakAt.length, 2);
  assert.equal(a.views.front.peakAt, null);
  assert.equal(Object.keys(c.views).length, 8);
  assert(c.views.front.maxPixels > 0 && c.views.front.maxPixels < 0.01);
  assert.equal(c.views.front.changedPixels, 0);
});

test('clip probe compares to rest, static probe compares only the named override', async (t) => {
  const file = await save(t, actor());
  const result = await probe(file, { ...settings, clip: 'Look', frames: 2 });
  assert.equal(result.comparison, 'clip-vs-rest');
  assert.equal(result.rows[0].movedVertices, 0);
  assert.equal(result.rows[1].views.front.maxPixels, 12);
  const still = await probe(file, { ...settings, morphs: [close], scale: 0.5 });
  assert.equal(still.comparison, 'overrides-vs-source');
  assert.equal(still.rows[0].views.front.maxPixels, 6);
  assert.equal(still.rows[0].maxMetres, 0.25);
  await assert.rejects(probe(file, settings), /clip or morph/);
  const paint = { base: '0'.repeat(64), pixels: [[1, 1, '888888']] };
  await assert.rejects(probe(file, { ...settings, paint }), /without paint/);
});

test('probe saves a portable matched pair, exact difference mask and machine-readable audit', async (t) => {
  const file = await save(t, actor());
  const path = (name) => join(file, '..', name);
  const p = {
    ...settings,
    clip: 0,
    poses: [
      { at: 0, holdMs: 180 },
      { at: 0, holdMs: 120, morphs: [close] },
    ],
  };
  await writeFile(path('plan.json'), JSON.stringify(p));
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      ['src/cli.js', 'probe', file, '--plan', path('plan.json'), '--out', path('report')],
      { encoding: 'utf8' },
    ),
  );
  assert.deepEqual(result, JSON.parse(await readFile(path('report/probe.json'))));
  const page = await readFile(path('report/index.html'), 'utf8');
  assert(page.includes(result.source));
  assert(!page.includes('<!--PROBE-->'));
  await bake(file, path('take'), p);
  await bake(file, path('base'), {
    ...p,
    poses: p.poses.map(({ at, holdMs }) => ({ at, holdMs })),
  });
  const raw = (name) =>
    sharp(path(name + '.png'))
      .raw()
      .toBuffer();
  const a = await raw('report/source'),
    b = await raw('report/sample'),
    mask = await raw('report/difference');
  assert(a.equals(await raw('base/lit')));
  assert(b.equals(await raw('take/lit')));
  for (let i = 0; i < a.length; i += 4) {
    const changed = a.readUInt32BE(i) !== b.readUInt32BE(i);
    assert.equal(mask[i + 3], changed ? 255 : 0);
    if (changed) assert.equal(mask[i], a[i + 3] === b[i + 3] ? 91 : 255);
  }
  await assert.rejects(probe(file, p, path('report')), /exists/);
});

test('a subpixel control change invalidates bound paint even when identical pixels survive', async (t) => {
  const file = await save(t, actor());
  const dir = join(file, '..', 'clean');
  const poses = [
    { at: 0, holdMs: 66 },
    { at: 0, holdMs: 100, morphs: [{ ...close, weight: 0.00001 }] },
  ];
  const pack = await bake(file, dir, { ...settings, clip: 0, poses });
  const art = {
    lit: pack.files['lit.png'],
    palette: { a: 'aabbcc' },
    cells: [{ view: 'front', frame: 2, x: 24, y: 24, rows: ['a'] }],
  };
  const painted = await paintPlan(dir, null, art);
  painted.poses[1].holdMs = 75;
  await bake(file, join(dir, '..', 'accepted'), painted);
  painted.poses[1].morphs[0].weight = 0.00002;
  await assert.rejects(bake(file, join(dir, '..', 'stale'), painted), /Stale paint/);
});

test('the motion library reuses an unchanged take and rebuilds just the changed expression', async (t) => {
  const file = await save(t, actor());
  const path = (id) => join(file, '..', id);
  const poses = [
    { at: 0, holdMs: 70 },
    { at: 0, holdMs: 100, morphs: [close] },
  ];
  const recipe = {
    assets: [
      {
        id: 'actor',
        source: 'rig.glb',
        plan: settings,
        motions: [{ id: 'rest' }, { id: 'test', clip: 0, poses, spriteMotion: true }],
      },
    ],
  };
  await writeFile(path('recipe.json'), JSON.stringify(recipe));
  await library(path('recipe.json'), path('one'));
  poses[1].morphs = [{ ...close, weight: 0.5 }];
  await writeFile(path('recipe.json'), JSON.stringify(recipe));
  const r = await library(path('recipe.json'), path('two'), path('one'));
  assert.equal(r.baked, 1);
  assert.equal(r.reused, 1);
  assert.equal((await verify(path('two'))).verified, 2);
});

test('omitted target channels add zero displacement, without scaling the base or polluting normals', async (t) => {
  const m = await loadModel(await save(t, actor({ split: false })));
  const sample = shapeSampler(m.meshes, {
    morphs: [close, { ...close, target: 'Detail', weight: 0.5 }],
  });
  const { pos, normal } = sample(m.meshes[0]);
  assert.deepEqual([...pos.slice(0, 3)], [0.25, 0.5, 0.25]);
  assert(Math.abs(normal[2] - 1 / Math.sqrt(5)) < 1e-6);
});

test('animated poses release their final state even if the bake fails', async (t) => {
  const m = await loadModel(await save(t, actor({ split: false })));
  const base = snapshot(m.meshes[0]).pos;
  render(m, plan({ ...settings, clip: 0, frames: 2 }));
  assert.deepEqual(snapshot(m.meshes[0]).pos, base);
  assert.throws(
    () => render(m, plan({ ...settings, pixelsPerMeter: 60, clip: 0, frames: 2 })),
    /Clipping/,
  );
  assert.deepEqual(snapshot(m.meshes[0]).pos, base);
});

test('per-pose controls override a take on repeated keys, then return to the take', async (t) => {
  const file = await save(t, actor());
  const row = { at: 0, holdMs: 120 };
  const poses = [row, { ...row, morphs: [close] }, row];
  const p = { ...settings, morphs: [{ ...close, weight: 0.5 }], clip: 0, poses };
  const pack = await bake(file, join(file, '..', 'blink'), p, { spriteMotion: true });
  assert.deepEqual(
    [0, 8, 16].map((i) => pack.boundsXYXYExclusive[i][1]),
    [12, 6, 12],
  );
  assert.deepEqual(pack.animation.sourceTimes, [0, 0, 0]);
  assert.deepEqual(pack.animation.times, [0, 0.12, 0.24]);
  const bad = (morphs) => plan({ ...p, poses: [row, { ...row, morphs }] });
  for (const invalid of [[close, close], [{ ...close, weight: -2 }], null])
    assert.throws(() => bad(invalid), /morph/i);
  const m = await loadModel(file);
  assert.throws(() => render(m, bad([{ ...close, target: 'Unknown' }])), /morph/i);
});

test('inspect distinguishes cubic in-between motion from constant keys, including unnamed groups', async (t) => {
  const m = await loadModel(await save(t, actor({ unnamed: true, cubic: true })));
  const control = m.info.morphs[0];
  assert(control.mesh);
  assert.deepEqual(m.info.clips[0].morphTracks, [
    { mesh: control.mesh, varying: ['Close'], minKey: 0, maxKey: 0 },
  ]);
  const time = timeline(m, plan({ clip: 0, frames: 3 }));
  time.pose(0.5);
  for (const part of m.meshes) assert.equal(part.morphTargetInfluences[0], 0.125);
  time.dispose();
});

function eye(factor = 1) {
  const { json: g, attribute: a, finish } = builder();
  const box = new BoxGeometry(0.5, 0.5, 0.5);
  const primitives = [0, 1, 2].map((material) => {
    const radius = [0.25, 0.375, 0.125][material];
    const d = [0, 0, 0.425][material];
    return {
      material,
      indices: a(box.index.array, 'SCALAR'),
      attributes: {
        POSITION: a(
          box.attributes.position.array.map((n, i) => n * radius * 4 + (i % 3 === 2 ? d : 0)),
          'VEC3',
          { min: [-radius, -radius, -radius + d], max: [radius, radius, radius + d] },
        ),
        NORMAL: a(box.attributes.normal.array, 'VEC3'),
      },
    };
  });
  g.meshes = [{ primitives }];
  g.nodes = [{ mesh: 0, name: 'Eye' }];
  g.scenes[0].nodes = [0];
  g.extensionsUsed = ['KHR_materials_transmission'];
  g.materials = [
    [0, 0, 1, 1],
    [1, 1, 1, 1],
    [1, 0, 0, 1],
  ].map((baseColorFactor, i) => ({
    name: ['Inner', 'Clear', 'Lid'][i],
    pbrMetallicRoughness: { metallicFactor: 0, baseColorFactor },
  }));
  g.materials[1].extensions = { KHR_materials_transmission: { transmissionFactor: factor } };
  return finish();
}

test('an explicit shell diagnostic removes color AND depth without hiding opaque occluders', async (t) => {
  const file = await save(t, eye());
  const m = await loadModel(file);
  assert.deepEqual(m.info.transmission, [
    { material: 1, name: 'Clear', canOmit: true, parts: [{ node: 0, primitive: 1 }] },
  ]);
  const base = render(m, plan(settings));
  const p = { ...settings, omitTransmission: [1] };
  const result = render(m, plan(p));
  const get = (b, x, layer = 'albedo') => [
    ...b.tiles[0].output[layer].subarray(4 * (24 * 48 + x), 4 * (24 * 48 + x + 1)),
  ];
  assert.deepEqual(get(base, 28), [255, 255, 255, 255]);
  assert.deepEqual(get(result, 28), [0, 0, 255, 255]);
  assert.deepEqual(get(result, 24), [255, 0, 0, 255]);
  assert.deepEqual(get(result, 31), [0, 0, 0, 0]);
  assert.deepEqual(get(render(m, plan(settings)), 28), get(base, 28));
  assert(result.tiles[0].distances[24 * 48 + 28] < base.tiles[0].distances[24 * 48 + 28]);
  const pack = await bake(file, join(file, '..', 'clear'), p);
  assert(pack.source.warnings.some((w) => w.includes('Omitted') && w.includes('Clear')));
  for (const id of [0, 12])
    assert.throws(() => render(m, plan({ ...settings, omitTransmission: [id] })), /transmission/i);
  for (const value of [null, {}, [1, 1], ['1'], [-1]])
    assert.throws(() => plan({ omitTransmission: value }), /transmission/i);
  const partial = await loadModel(await save(t, eye(0.5)));
  assert.throws(() => render(partial, plan(p)), /transmission/i);
});
