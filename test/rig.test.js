import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rename, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { BoxGeometry } from 'three';
import { builder } from '../examples/case.js';
import { library, verify } from '../src/library.js';
import { bake } from '../src/bake.js';
import { openRig, rebake, poseProject } from '../src/repose.js';
import { readRig } from '../src/rig.js';
import { hash } from '../src/model.js';
import { json } from '../src/storage.js';
import { directions } from '../src/plan.js';
import { attach, localAnchors } from '../src/attach.js';
import { deliver, checkRuntime } from '../src/deliver.js';
import { review } from '../src/review.js';

const cli = (...args) =>
  execFileSync(process.execPath, ['src/cli.js', ...args], { stdio: 'pipe', encoding: 'utf8' });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
function puppet(extra) {
  const { json: g, attribute: a, finish } = builder(),
    box = new BoxGeometry(0.1, 0.6, 0.1),
    v = box.attributes.position;
  const attributes = {
    POSITION: a(v.array, 'VEC3', { min: [-0.05, -0.3, -0.05], max: [0.05, 0.3, 0.05] }),
    NORMAL: a(box.attributes.normal.array, 'VEC3'),
    JOINTS_0: a(new Uint16Array(v.count * 4), 'VEC4'),
    WEIGHTS_0: a(
      Float32Array.from({ length: v.count * 4 }, (_, i) => (i % 4 ? 0 : 1)),
      'VEC4',
    ),
  };
  g.meshes = [{ primitives: [{ attributes, indices: a(box.index.array, 'SCALAR') }] }];
  g.nodes = [
    { name: 'Shoulder', children: [1] },
    { name: 'Wrist', translation: [0.16, 0, 0], children: [2] },
    { name: 'Hilt', translation: [0, 0.3, 0] },
    { mesh: 0, skin: 0 },
  ];
  g.skins = [{ joints: [1], skeleton: 1 }];
  g.scenes[0].nodes = [0, 3];
  const input = a(new Float32Array([0, 1]), 'SCALAR', { min: [0], max: [1] });
  const output = a(new Float32Array([0, 0, 0, 1, 0, 0, 1, 0]), 'VEC4');
  g.animations = [
    {
      name: 'Swing',
      samplers: [{ input, output, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }],
    },
  ];
  extra?.(g, a);
  return finish();
}
async function fixture(t) {
  const d = await mkdtemp(join(tmpdir(), 'retained-rig-'));
  t.after(() => rm(d, { recursive: true, force: true }));
  const f = (n) => join(d, n),
    src = puppet();
  const p = {
    clip: 'Swing',
    size: 48,
    pivot: [24, 24],
    samples: 1,
    pixelsPerMeter: 33,
    scale: 1.15,
    elevation: 23,
    origin: [0.02, 0.03, -0.04],
    poses: [
      { at: 0, holdMs: 180 },
      { at: 0.25, holdMs: 20 },
      { at: 1, holdMs: 80 },
    ],
    sockets: [{ name: 'grip', node: 'Hilt' }],
  };
  const channel = {
    kind: 'hermite_bezier_so3',
    node: 1,
    timing: 1,
    q_mean_xyzw: [0, 0, 0, 1],
    knot_times_s: [0, 0.5, 1],
    knot_values: [
      [0, 0, 0],
      [0, 0, Math.PI / 2],
      [0, 0, Math.PI],
    ],
    in_slopes: Array(3).fill([0, 0, Math.PI]),
    out_slopes: Array(3).fill([0, 0, Math.PI]),
  };
  const drive = {
    format: 'glb-to-2p5d/drive-1',
    source: hash(src),
    clip: 0,
    channels: [channel],
    warp: [
      [0, 0],
      [0.25, 0.5],
      [1, 1],
    ],
  };
  await writeFile(f('actor.glb'), src);
  await writeFile(f('plan.json'), JSON.stringify(p));
  await writeFile(f('drive.json'), JSON.stringify(drive));
  return { f, src, p, drive, channel };
}
test('move the pack, delete the external GLB, drive the skin, compare every view and reopen in editor coordinates', async (t) => {
  const { f, src } = await fixture(t);
  cli('bake', f('actor.glb'), '--plan', f('plan.json'), '--out', f('raw'), '--keep-rig');
  await rename(f('raw'), f('moved'));
  await rm(f('actor.glb'));
  cli('rebake', f('moved'), '--out', f('new'), '--drive', f('drive.json'), '--sprite-motion');
  const m = await json(f('new/manifest.json')),
    old = await json(f('moved/manifest.json'));
  assert.deepEqual(await readFile(f('new/rig.glb')), src);
  assert.notEqual(m.files['lit.png'], old.files['lit.png']);
  const recipe = { assets: [{ id: 'actor', motions: [{ id: 'swing', pack: 'new' }] }] };
  await writeFile(f('set.json'), JSON.stringify(recipe));
  await library(f('set.json'), f('lib'));
  assert.equal((await verify(f('lib'))).verified, 1);
  const retained = await openRig(f('lib/packs/actor/swing/main'));
  near(
    retained.sample({ row: 1, draw: false }).pose.nodes.find((n) => n.name === 'Hilt').world[12],
    -0.14,
  );
  retained.dispose();
  const repeat = await rebake(f('new'), f('repeat'));
  assert.deepEqual(repeat.files['lit.png'], m.files['lit.png']);
  const rig = await openRig(f('new'));
  const h = rig.sample({ row: 1, draw: false }).pose.nodes.find((n) => n.name === 'Hilt');
  near(h.world[12], -0.14);
  near(h.world[13], 0);
  const midway = rig.sample({ at: 0.125, draw: false }).pose.nodes.find((n) => n.name === 'Hilt');
  assert.ok(midway.world[13] > 0 && midway.world[13] < 0.3);
  const again = rig.sample({ row: 1, draw: false }).pose.nodes.find((n) => n.name === 'Hilt');
  assert.deepEqual(again, h);
  for (const [column, view] of directions.entries()) {
    const { tile, skeleton, pose } = rig.sample({ row: 1, view });
    const pixels = await sharp(f('new/lit.png'))
      .extract({ left: column * 48, top: 48, width: 48, height: 48 })
      .raw()
      .toBuffer();
    assert.deepEqual(pixels, tile.output.lit);
    assert.deepEqual(pose.sockets, m.sockets[column + 8]);
    const joint = skeleton.bones.find((b) => b.name === 'Hilt');
    assert.equal(joint.parent, 'Wrist');
    assert.equal(skeleton.bones.find((b) => b.name === 'Wrist').deform, true);
    const [x, y, z] = joint.head;
    near(24 + x * 33, pose.sockets.grip[0]);
    near(24 - z * 33, pose.sockets.grip[1]);
    near(-y, pose.sockets.grip[2]);
  }
  assert.equal(rig.duration, 1);
  assert.throws(() => rig.sample({ at: 1.1 }), /outside/);
  assert.throws(() => rig.sample({ view: 'other' }), /view/);
  assert.throws(() => rig.sample({ row: 2, at: 0 }), /either/);
  rig.dispose();
  cli('pose', f('new'), '--row', '1', '--view', 'left', '--out', f('snapshot'));
  const project = await json(f('snapshot/sprite-motion.project.json'));
  assert.equal(project.characters[0].skeleton.bones.length, 4);
  assert.deepEqual(
    Buffer.from(project.characters[0].sprite.src.split(',')[1], 'base64'),
    await readFile(f('snapshot/sprite.png')),
  );
  near((await json(f('snapshot/pose.json'))).time, 0.25);
  assert.equal((await poseProject(f('new'), f('frame'))).time, 0);
  assert.equal(
    JSON.parse(cli('pose', f('moved'), '--at', '.125', '--out', f('t'), '--drive', f('drive.json')))
      .time,
    0.125,
  );
});
test('reject stale, malformed or unsupported curves and corrupt packs', async (t) => {
  const { f, p, drive, channel } = await fixture(t);
  await bake(f('actor.glb'), f('pack'), p, { keepRig: true });
  await assert.rejects(bake(f('actor.glb'), f('x'), p, { drive }), /keep-rig/);
  await assert.rejects(
    bake(f('actor.glb'), f('x'), p, { keepRig: true, expectedSource: 'other' }),
    /source changed/,
  );
  for (const invalid of [
    { source: 'x' },
    { clip: 9 },
    { warp: null },
    {
      warp: [
        [0, 0],
        [0.8, 0.5],
        [1, 0.1],
      ],
    },
    { channels: [] },
    { channels: [channel, channel] },
    { extra: 0 },
    ...[
      { node: 8 },
      { kind: 'fourier_so3' },
      { timing: 2 },
      { q_mean_xyzw: [0, 0, 0, 0] },
      { knot_times_s: [0, 0, 1] },
      { in_slopes: [[0]] },
    ].map((change) => ({ channels: [{ ...channel, ...change }] })),
  ]) {
    await assert.rejects(
      openRig(f('pack'), { drive: { ...drive, ...invalid } }),
      /motion|Armature/i,
    );
  }
  const target = f('pack/rig.glb'),
    metadata = f('pack/rig.json'),
    manifest = f('pack/manifest.json');
  const m = await json(manifest);
  m.plan.elevation = 58;
  await writeFile(manifest, JSON.stringify(m));
  await assert.rejects(readRig(f('pack')), /match/);
  m.plan.elevation = 23;
  await writeFile(manifest, JSON.stringify(m));
  const corrupted = puppet();
  corrupted[corrupted.length - 1] ^= 1;
  await writeFile(target, corrupted);
  await assert.rejects(openRig(f('pack')), /changed/);
  await writeFile(metadata, '{}');
  await assert.rejects(readRig(f('pack')), /metadata/);
  await writeFile(manifest, '{}');
  await assert.rejects(readRig(f('pack')), /keep-rig/);
});
test('edited limb and prop stay in register between keys and expose depth in a pose project', async (t) => {
  const { f, p, drive, channel } = await fixture(t);
  p.sockets.push({ name: 'edge', node: 'Hilt', offset: [0, 0.1, 0] });
  await bake(f('actor.glb'), f('pack'), p, { keepRig: true });
  const rig = await openRig(f('pack'), {
    drive: { ...drive, channels: [{ ...channel, timing: 0 }] },
  });
  const snap = rig.sample({ at: 0.25, view: 'front_right' });
  const projected = snap.skeleton.bones.find((b) => b.name === 'socket-edge');
  const a = snap.pose.sockets.edge;
  near(projected.head[0] * 33 + 24, a[0]);
  near(projected.head[1], -a[2]);
  near(24 - projected.head[2] * 33, a[1]);
  const h = snap.pose.nodes.find((n) => n.name === 'Hilt');
  near(h.world[12], 0.16 - 0.3 * Math.SQRT1_2);
  assert.equal(snap.skeleton.projection.source, drive.source);
  rig.dispose();
  await assert.rejects(bake(f('actor.glb'), f('other'), p, { drive }), /keep-rig/);
  const bad = await openRig(f('pack'), {
    drive: {
      ...drive,
      channels: [{ ...channel, knot_values: Array(3).fill([1.7e308, 1.7e308, 1.7e308]) }],
    },
  });
  assert.throws(() => bad.sample(), /Non-finite/);
  bad.dispose();
});

test('keys keep stored float times, require a clock on mixed tracks and seek without history', async (t) => {
  const { f, p } = await fixture(t);
  const data = puppet((g, a) => {
    const anim = g.animations[0];
    const input = a(new Float32Array([0, 53 / 60, 1]), 'SCALAR', { min: [0], max: [1] });
    const output = a(new Float32Array([0, 0, 0, 0.1, 0.02, 0, 0, 0, 0]), 'VEC3');
    anim.samplers.push({ input, output, interpolation: 'STEP' });
    anim.channels.push({ sampler: 1, target: { node: 0, path: 'translation' } });
  });
  await writeFile(f('actor.glb'), data);
  await bake(f('actor.glb'), f('mixed'), { ...p, exactRotations: true }, { keepRig: true });
  const { shared, tracks } = JSON.parse(cli('keys', f('mixed')));
  assert.equal(shared, false);
  assert.deepEqual(
    tracks.map((t) => t.count),
    [2, 3],
  );
  const rig = await openRig(f('mixed'));
  assert.throws(() => rig.sample({ key: 1 }), /Different key/);
  assert.throws(() => rig.sample({ key: 1, track: 1, row: 0 }), /Choose one/);
  assert.throws(() => rig.sample({ track: 0 }), /needs/);
  assert.throws(() => rig.sample({ track: 1, key: 3 }), /Invalid/);
  const ref = rig.sample({ key: 1, track: 1 });
  assert.equal(ref.pose.time, Math.fround(53 / 60));
  assert.notEqual(ref.pose.time, 53 / 60);
  const before = rig.sample({ at: ref.pose.time - 1e-8 });
  assert.notDeepEqual(before.tile.output.lit, ref.tile.output.lit);
  for (const n of [2, 0, 1]) rig.sample({ track: 1, key: n });
  assert.deepEqual(rig.sample({ at: ref.pose.time }).tile.output.lit, ref.tile.output.lit);
  rig.dispose();
  const report = JSON.parse(
    cli('pose', f('mixed'), '--key', '1', '--track', '1', '--out', f('test')),
  );
  assert.equal(report.time, ref.pose.time);
  const loaded = await json(f('test/pose.json'));
  assert.deepEqual(loaded.sockets, ref.pose.sockets);
  assert.equal(loaded.track, 1);
  assert.throws(() => cli('keys', f('mixed'), '--runtime'), /Invalid options/);
});

function place(project) {
  const c = project.characters[0];
  for (const k of ['cx', 'cz', 'height']) c.sprite[k] = Math.round(c.sprite[k] * 1e4) / 1e4;
  c.weapons = [
    {
      id: 'w1',
      libId: 'l',
      bone: 'Wrist',
      offset: [0.05, -0.03],
      depthY: 0.02,
      rotationDeg: 90,
      scale: 0.5,
    },
  ];
  project.library = [{ id: 'l', gripAnchor: [0.5, 0.8], tipAnchor: [0.5, 0.1], aspect: 0.5 }];
  return project;
}

test('saved V3 prop becomes a rotating pair of sockets with the right scale, depth and grip', async (t) => {
  const { f, p } = await fixture(t);
  const src = puppet((g) => {
    g.nodes[1].scale = [1.6, 0.89, 1.2];
  });
  await writeFile(f('actor.glb'), src);
  await bake(f('actor.glb'), f('raw'), p, { keepRig: true });
  const result = JSON.parse(cli('review', f('raw'), '--out', f('review')));
  assert.equal(result.views, 8);
  const text = await readFile(f('review/index.html'), 'utf8');
  const cells = JSON.parse(text.match(/id="data">(.+)<\/script>/)[1]).cells;
  const project = place(cells[15].project);
  assert.deepEqual(cells[15].bounds, (await json(f('raw/manifest.json'))).boundsXYXYExclusive[15]);
  assert.equal(project.characters[0].skeleton.bones.length,4);
  await writeFile(f('placed.json'), JSON.stringify(project));
  const m = JSON.parse(
    cli(
      'attach',
      f('raw'),
      '--project',
      f('placed.json'),
      '--name',
      'sabre',
      '--tip-depth',
      '.123',
      '--weapon',
      'w1',
      '--out',
      f('held'),
    ),
  );
  assert.equal(m.sockets.length, 2);
  const rig = await openRig(f('held')),
    before = await json(f('raw/manifest.json')),
    after = await json(f('held/manifest.json'));
  assert.equal(before.files['lit.png'], after.files['lit.png']);
  const pose = rig.sample({ row: 1, view: 'front_right' }).pose;
  const wrist = pose.nodes.find((n) => n.name === 'Wrist').pixel;
  const { ['sabre-grip']: grip, ['sabre-tip']: tip } = pose.sockets;
  near(grip[0] - wrist[0], 33 * 0.05);
  near(grip[1] - wrist[1], 33 * 0.03);
  near(grip[2] - wrist[2], -0.02);
  const [lo, hi] = project.characters[0].skeleton.bbox.z;
  near(tip[0] - grip[0], 33 * (hi - lo) * 0.5 * 0.7);
  near(tip[1], grip[1]);
  near(tip[2] - grip[2], -0.123);
  for (let i = 0; i < 24; i++)
    assert.deepEqual(
      rig.sample({ row: Math.floor(i / 8), view: directions[i % 8], draw: false }).pose.sockets,
      after.sockets[i],
    );
  assert.notDeepEqual(after.sockets[0]['sabre-tip'], after.sockets[16]['sabre-tip']);
  rig.dispose();
  await assert.rejects(attach(f('held'), project, f('not-this')), /revision/);
  const mutate = async (edit, pattern) => {
    const q = structuredClone(project);
    edit(q.characters[0], q);
    await assert.rejects(attach(f('raw'), q, f('bad')), pattern);
  };
  await mutate((c) => (c.skeleton.bones[0].head[0] += 1), /Skeleton/);
  await mutate((c) => (c.sprite.cx += 0.01), /registration/);
  await mutate((c) => (c.sprite.src = cells[0].project.characters[0].sprite.src), /pixels/);
  await mutate((c) => (c.skeleton = null), /Save project/);
  await mutate((c) => (c.weapons[0].offset = [0]), /Invalid placement/);
  await mutate((c) => c.weapons.push(c.weapons[0]), /weapon/);
  await mutate((c) => (c.weapons[0].bone = 'missing'), /bone/);
  await mutate((c, p) => (p.library[0].tipAnchor = p.library[0].gripAnchor), /distinct/);
  await assert.rejects(attach(f('raw'), { version: 4 }, f('bad')), /v3/);
  await assert.rejects(attach(f('raw'), project, f('bad'), { name: '../x' }), /name/);
  const c = project.characters[0];
  assert.throws(
    () =>
      localAnchors({ world: Array(16).fill(0) }, c.skeleton, c.weapons[0], project.library[0], 0),
    /singular/,
  );
});

test('runtime delivery verifies only the exact rendered layers and preserves approved held poses', async (t) => {
  const { f, p, drive } = await fixture(t);
  await bake(f('actor.glb'), f('master'), p, { keepRig: true, drive, spriteMotion: true });
  const m = await json(f('master/manifest.json'));
  await writeFile(f('master/notes.md'), 'private');
  const r = JSON.parse(cli('deliver', f('master'), '--out', f('game')));
  const target = await json(f('game/manifest.json'));
  const expectedFiles = [...m.layers.map((k) => k + '.png'), ...(m.rows > 1 ? ['turnaround.png'] : [])];
  assert.deepEqual(Object.keys(target.files).sort(), expectedFiles.sort());
  assert.deepEqual(target.charter, m.charter);
  assert.equal(target.animation.sourceTimes, undefined);
  assert.deepEqual(target.animation.times, m.animation.times);
  assert.deepEqual(target.sockets, m.sockets);
  assert.doesNotMatch(JSON.stringify(target), /Wrist|Swing|Hilt|private|rig\.glb|sprite-motion/);
  assert.equal((await readdir(f('game'))).length, expectedFiles.length + 1);
  for (const name in target.files) assert.equal(target.files[name], m.files[name]);
  assert.equal(JSON.parse(cli('verify', f('game'), '--runtime')).runtime, r.runtime);
  await writeFile(f('game/private.glb'), 'bad');
  await assert.rejects(checkRuntime(f('game')), /inventory/);
  await rm(f('game/private.glb'));
  await writeFile(f('game/lit.png'), 'bad');
  await assert.rejects(checkRuntime(f('game')), /layer/);
  await writeFile(f('game/manifest.json'), JSON.stringify({ ...target, plan: {} }));
  await assert.rejects(checkRuntime(f('game')), /manifest/);
  const recipe = {
    assets: [
      {
        id: 'actor',
        motions: [
          { id: 'cut', pack: 'master', approved: r.master, note: 'private' },
          { id: 'reject', pack: 'master', rejected: r.master },
          { id: 'pending', pack: 'master' },
          { id: 'stale', pack: 'master', approved: '0'.repeat(64) },
        ],
      },
    ],
  };
  await writeFile(f('set.json'), JSON.stringify(recipe));
  const lib = await library(f('set.json'), f('lib'));
  assert.equal(lib.masters, 4);
  const b = JSON.parse(cli('deliver', f('lib'), '--approved-only', '--out', f('batch')));
  assert.deepEqual(b, { receipts: [{ id: 'actor/cut/main', ...r }], omitted: 3 });
  assert.deepEqual(await checkRuntime(f('batch')), { verified: 1 });
  await writeFile(f('batch/packs/actor/extra'), 'private');
  await assert.rejects(checkRuntime(f('batch')), /inventory/);
  const batch = await json(f('batch/runtime.json'));
  batch.entries[0].runtime = 'changed';
  await writeFile(f('batch/runtime.json'), JSON.stringify(batch));
  await assert.rejects(checkRuntime(f('batch')), /Changed runtime manifest/);
  delete recipe.assets[0].motions[0].approved;
  await writeFile(f('set.json'), JSON.stringify(recipe));
  await library(f('set.json'), f('none'));
  await assert.rejects(deliver(f('none'), f('blank'), { approvedOnly: true }), /No current/);
  await assert.rejects(readdir(f('blank')), /ENOENT/);
  await writeFile(f('master/rig.glb'), 'bad');
  await assert.rejects(deliver(f('master'), f('broken')), /Changed pack/);
  await assert.rejects(review(f('master'), f('broken')), /Changed pack/);
});
