import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import { builder, makeCase } from '../examples/case.js';
import { loadModel, snapshot, timeline, hash } from '../src/model.js';
import { plan, project } from '../src/plan.js';
import { raster, finishDepth, layers } from '../src/raster.js';
import { bake } from '../src/bake.js';

async function setup(t, bytes) {
  const dir = await mkdtemp(join(tmpdir(), 'glb-sprite-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const model = join(dir, 'test.glb');
  await writeFile(model, bytes);
  return { dir, model, out: join(dir, 'result') };
}

test('64 pixels is a physical reference. All views preserve the pivot and relative heights.', () => {
  const p = plan({ samples: 1 });
  for (let i = 0; i < 8; i++) {
    const pos = [0, 0, 0, 0, 1.75, 0, 0, 1.3125, 0];
    const { coords: v } = project({ pos, normal: pos }, p, i, { min: Infinity, max: -Infinity });
    assert.deepEqual([v[0], v[1]], [48, 84]);
    assert.ok(Math.abs(v[4] - 20) < 1e-7 && Math.abs(v[7] - 36) < 1e-7);
  }
  assert.deepEqual(plan({ size: 128 }).pivot, [64, 112]);
});

test('default pivots land on pixel edges for every supported tile size', () => {
  for (let size = 16; size <= 512; size++) {
    const { pivot } = plan({ size });
    assert.deepEqual(pivot, [Math.round(size / 2), Math.round((size * 7) / 8)]);
  }
  assert.deepEqual(plan({ size: 101, pivot: [20, 90] }).pivot, [20, 90]);
  assert.throws(() => plan({ size: 101, pivot: [50.5, 90] }), /integer pivot/);
});

function box(hex, z) {
  const mesh = new Mesh(new BoxGeometry(0.5, 0.5, 0.1), new MeshStandardMaterial({ color: hex }));
  mesh.position.z = z;
  mesh.updateMatrixWorld(true);
  return snapshot(mesh);
}

test('a nearer panel wins in both draw orders. Z and screen X must not alias', () => {
  const front = box(0xff0000, 0.2),
    back = box(0x0000ff, -0.2);
  for (const parts of [
    [front, back],
    [back, front],
  ]) {
    const range = { min: Infinity, max: -Infinity };
    const p = plan({ samples: 1, elevation: 0, pivot: [48, 48] });
    const a = raster(parts, p, 0, range),
      b = raster(parts, p, 4, range);
    finishDepth(a, range);
    for (const x of [40, 48, 56]) {
      const h = (48 * 96 + x) * 4;
      assert.deepEqual([...a.output.albedo.subarray(h, h + 4)], [255, 0, 0, 255]);
      assert.deepEqual([...b.output.albedo.subarray(h, h + 4)], [0, 0, 255, 255]);
      assert.equal(a.output.depth[h], 255);
      assert.equal(a.output.normal[h + 2], 255);
    }
  }
});

test('embedded decal, stable straight-alpha layers, identical repeat bake, no overwrite', async (t) => {
  const { model, out } = await setup(t, await makeCase());
  const params = { pivot: [48, 71], clip: 'Unlatch', frames: 4, loop: true, samples: 2 };
  const m = await bake(model, out, params);
  assert.deepEqual(m.animation.times, [0, 0.25, 0.5, 0.75]);
  assert.equal(m.source.images, 1);
  assert.deepEqual(m.godot.offset, [0, 23]);
  assert.deepEqual(m.files, (await bake(model, out + '2', params)).files);
  await assert.rejects(() => bake(model, out, params), /already exists/);
  let alpha;
  for (const layer of layers) {
    const bytes = await readFile(join(out, layer + '.png'));
    assert.equal(hash(bytes), m.files[layer + '.png']);
    const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [768, 384, 4]);
    const a = data.filter((v, i) => i % 4 === 3);
    if (alpha) assert.deepEqual(alpha, a);
    else alpha = a;
    assert.ok(a.includes(0) && a.includes(255) && a.includes(128));
    if (layer === 'albedo') {
      assert.ok(data.includes(Buffer.from([255, 222, 141, 255])));
      assert.ok(data.includes(Buffer.from([34, 57, 58, 255])));
      assert.notDeepEqual(data.subarray(0, 768 * 96 * 4), data.subarray(768 * 96 * 4, 768 * 96 * 8));
    }
    if (layer === 'normal')
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        assert.ok(Math.abs(Math.hypot(...[0, 1, 2].map((c) => data[i + c] / 127.5 - 1)) - 1) < 0.008);
      }
  }
});

test('CLI inspect, export and invalid plan handling are available without a model server', async (t) => {
  const { dir, model, out } = await setup(t, await makeCase());
  const run = (...args) =>
    JSON.parse(execFileSync(process.execPath, ['src/cli.js', ...args], { encoding: 'utf8' }));
  assert.equal(run('inspect', model).clips[0].name, 'Unlatch');
  const path = join(dir, 'plan.json');
  await writeFile(path, '{"pivot":[48,65]}');
  assert.equal(run('bake', model, '--plan', path, '--out', out).directions, 8);
  assert.ok((await readdir(out)).includes('manifest.json'));
});

test('no silent crop, invented clip, loose plan field or partial output', async (t) => {
  const { dir, model, out } = await setup(t, await makeCase());
  for (const [options, reason] of [
    [{ scale: 10 }, /Clipping/],
    [{ clip: 'missing' }, /unique/],
    [{ frames: 3 }, /Select/],
    [{ pivot: [1, -1] }, /pivot/],
    [{ yaw: 45 }, /Unknown/],
    [{ samples: 0 }, /samples/],
  ]) {
    await assert.rejects(() => bake(model, out, options), reason);
  }
  assert.deepEqual(await readdir(dir), ['test.glb']);
});

test('reject invalid GLB, external images, KTX2 and translucent inputs with clear reasons', async (t) => {
  const { model } = await setup(t, Buffer.from('bad'));
  await assert.rejects(() => loadModel(model), /complete binary/);
  for (const [data, reason] of [
    [{ images: [{ uri: 'sibling.png' }] }, /self-contained/],
    [{ extensionsRequired: ['KHR_texture_basisu'] }, /master/],
    [{ materials: [{ alphaMode: 'BLEND' }] }, /BLEND/],
  ]) {
    const b = builder();
    Object.assign(b.json, data);
    await writeFile(model, b.finish());
    await assert.rejects(() => loadModel(model), reason);
  }
});

// A real GLB skin, one bound joint, non-linear translation and a separate morph target.
test('skinned vertex tracks CUBICSPLINE at intermediate time and a one-shot keeps its endpoint', async (t) => {
  const { json: g, attribute: a, finish } = builder(),
    f = (v) => new Float32Array(v);
  g.scenes[0].nodes = [0, 1];
  g.nodes = [{ mesh: 0, skin: 0 }, { name: 'hand' }];
  g.skins = [{ joints: [1] }];
  const position = a(f([0, 0, 0, 1, 0, 0, 0, 1, 0]), 'VEC3', { min: [0, 0, 0], max: [1, 1, 0] });
  const weights = a(f([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 'VEC4');
  const joints = a(new Uint16Array(12), 'VEC4');
  const morph = a(f([0, 0, 1, 0, 0, 0, 0, 0, 0]), 'VEC3', { min: [0, 0, 0], max: [0, 0, 1] });
  g.meshes = [
    {
      weights: [0.25],
      primitives: [
        {
          attributes: { POSITION: position, JOINTS_0: joints, WEIGHTS_0: weights },
          targets: [{ POSITION: morph }],
        },
      ],
    },
  ];
  const input = a(f([0, 1]), 'SCALAR', { min: [0], max: [1] });
  const output = a(f([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]), 'VEC3');
  g.animations = [
    {
      channels: [{ target: { node: 1, path: 'translation' }, sampler: 0 }],
      samplers: [{ input, output, interpolation: 'CUBICSPLINE' }],
    },
  ];
  const { model } = await setup(t, finish());
  const scene = await loadModel(model);
  const track = timeline(scene, plan({ clip: 0, frames: 5 }));
  assert.deepEqual(track.times, [0, 0.25, 0.5, 0.75, 1]);
  for (const time of [0, 0.25, 1, 0]) {
    track.pose(time);
    const data = snapshot(scene.meshes[0]);
    assert.ok(Math.abs(data.pos[0] - time * time * (3 - 2 * time)) < 1e-6);
    assert.equal(data.pos[2], 0.25);
    assert.ok(data.normal.every(Number.isFinite));
  }
});

test('named handle follows its hinge at subpixel precision. Unbound and duplicate names fail', async (t) => {
  const { model, out } = await setup(t, await makeCase());
  const s = { name: 'handle', node: 'lid', offset: [0.1, 0.21, 0.36] };
  const opts = { clip: 0, frames: 3, samples: 1, pivot: [48, 70], sockets: [s] };
  const m = await bake(model, out, opts);
  assert.equal(m.sockets.length, 24);
  const x = m.plan.pixelsPerMeter * 0.1;
  assert.ok(Math.abs(m.sockets[0].handle[0] - 48 - x) < 1e-6);
  assert.ok(Math.abs(m.sockets[4].handle[0] - 48 + x) < 1e-6);
  assert.ok(m.sockets[8].handle[1] < m.sockets[0].handle[1]);
  assert.deepEqual(m.sockets[0], m.sockets[16]);
  assert.throws(() => plan({ sockets: [s, s] }), /duplicate socket/);
  await assert.rejects(
    () => bake(model, out + 'a', { ...opts, sockets: [{ ...s, node: 'nope' }] }),
    /one node/,
  );
});
