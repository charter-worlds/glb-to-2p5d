import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { BoxGeometry, Quaternion, Vector3 } from 'three';
import { builder } from '../examples/case.js';
import { loadModel, hash, timeline } from '../src/model.js';
import { plan } from '../src/plan.js';
import { json } from '../src/storage.js';
import { verify } from '../src/library.js';
import { clipWriter } from '../src/clip-writer.js';
import { applyPose, compileScore, mountForPlayback } from '../src/direction.js';
import { direct } from '../src/direct.js';

const near = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b);
function source(interpolation = 'LINEAR', skinned = false) {
  const { json: g, attribute, finish } = builder();
  const box = new BoxGeometry(0.1, 0.12, 0.24);
  const attributes = {
    POSITION: attribute(box.attributes.position.array, 'VEC3', {
      min: [-0.05, -0.06, -0.12],
      max: [0.05, 0.06, 0.12],
    }),
    NORMAL: attribute(box.attributes.normal.array, 'VEC3'),
  };
  g.meshes = [{ primitives: [{ attributes, indices: attribute(box.index.array, 'SCALAR') }] }];
  const angle = Math.PI / 8;
  g.nodes = [
    { name: 'Body', children: [1, 2], rotation: [0, Math.sin(angle), 0, Math.cos(angle)] },
    { name: 'Wrist.R', mesh: 0, translation: [0.22, 0.15, 0] },
    { name: 'Foot', mesh: 0, translation: [0, -0.3, 0] },
    {
      name: 'Stand',
      translation: [-0.12, 0, 0.1],
      rotation: [0, 0, -Math.sin(angle), Math.cos(angle)],
      children: [4],
    },
    { name: 'Prop', mesh: 0 },
  ];
  g.scenes[0].nodes = [0, 3];
  if (skinned) {
    delete g.nodes[1].mesh;
    const count = box.attributes.position.count;
    g.nodes.push({ name: 'Glove', mesh: 1, skin: 0 });
    g.scenes[0].nodes.push(5);
    g.skins = [{ joints: [1], skeleton: 1 }];
    const skin = {
      ...attributes,
      JOINTS_0: attribute(new Uint16Array(count * 4), 'VEC4'),
      WEIGHTS_0: attribute(
        Float32Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
        'VEC4',
      ),
    };
    g.meshes.push({
      primitives: [{ attributes: skin, indices: g.meshes[0].primitives[0].indices }],
    });
  }
  const input = attribute(new Float32Array([0, 0.5, 1]), 'SCALAR', { min: [0], max: [1] });
  g.animations = [1, -1].map((sign, i) => {
    const q = sign * Math.SQRT1_2;
    const output = attribute(
      new Float32Array([0, 0, 0, 1, q, 0, 0, Math.SQRT1_2, 0, 0, 0, 1]),
      'VEC4',
    );
    return {
      name: i ? 'Down' : 'Up',
      samplers: [{ input, output, interpolation }],
      channels: [{ target: { node: 1, path: 'rotation' }, sampler: 0 }],
    };
  });
  return finish();
}

async function setup(t, mode, skinned) {
  const dir = await mkdtemp(join(tmpdir(), 'direction-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bytes = source(mode, skinned),
    file = join(dir, 'arm.glb'),
    out = join(dir, 'result');
  await writeFile(file, bytes);
  const beats = [0, 0.25, 0.5, 0.75, 1].map((at, i) => ({
    name: ['start', 'lift', 'pause', 'ease', 'end'][i],
    at,
    holdMs: 60,
  }));
  const score = {
    source: hash(bytes),
    rate: 120,
    protect: ['Foot'],
    prop: {
      node: 'Prop',
      hand: 'Wrist.R',
      palm: { offset: [0, 0.03, 0.1], degrees: [0, 30, 0] },
      handle: { offset: [0.04, 0, 0], degrees: [0, 0, 60] },
      maxGapMm: 0.1,
      maxAngleDeg: 0.05,
    },
    plan: { size: 48, pivot: [24, 24], samples: 1, pixelsPerMeter: 36 },
    actors: [
      { id: 'plain', reference: 'Neutral reference', intent: 'Original movement.', layers: [] },
      {
        id: 'accent',
        reference: 'Guest </script> $&',
        intent: 'Rotate only on arrival.',
        holds: { pause: 105 },
        layers: [
          { node: 'Wrist.R', keys: { start: [0, 0, 0], pause: [0, 0, 90], end: [0, 0, 0] } },
          { node: 'Wrist.R', action: 'lower', keys: { start: [0, 15, 0] } },
        ],
      },
    ],
    actions: [
      { id: 'raise', clip: 'Up', beats },
      { id: 'lower', clip: 1, beats },
    ],
    match: { actors: ['plain', 'accent'], actions: ['raise', 'lower'], window: [2, 4] },
  };
  return { dir, bytes, file, out, score };
}

test('adding intermediate keys leaves the rotation at an authored drawing unchanged', async (t) => {
  const { file } = await setup(t);
  const model = await loadModel(file);
  const node = Array.from(model.nodeIndices).find(([, i]) => i === 1)[0];
  const track = model.animations[0].tracks[0];
  const original = node.quaternion.clone();
  const expected = new Quaternion().fromArray(track.values, 4).normalize();
  const sample = () => {
    const clock = timeline(model, plan({ clip: 0, frames: 3, exactRotations: true }));
    clock.pose(0.5);
    assert.deepEqual(node.quaternion.toArray(), expected.toArray());
    const matrix = node.matrixWorld.toArray();
    clock.pose(0.25);
    near(node.quaternion.clone().normalize().angleTo(new Quaternion().slerp(expected, 0.5)), 0);
    clock.pose(1);
    clock.pose(0.5);
    assert.deepEqual(node.matrixWorld.toArray(), matrix);
    clock.dispose();
    assert.deepEqual(node.quaternion.toArray(), original.toArray());
    return matrix;
  };
  const sparse = sample();
  track.times = new Float32Array([0, 0.5, 0.51, 1]);
  track.values = new Float32Array([
    ...track.values.slice(0, 8),
    ...expected.clone().slerp(original, 0.02).toArray(),
    ...track.values.slice(8),
  ]);
  assert.deepEqual(sample(), sparse);
  assert.throws(() => plan({ exactRotations: 1 }), /boolean/);
});

test('direct CLI exports real clips, named beats, independent prop channels, review and provenance', async (t) => {
  const { dir, bytes, file, out, score } = await setup(t);
  const scoreFile = join(dir, 'score.json');
  await writeFile(scoreFile, JSON.stringify(score));
  const cli = (...args) =>
    execFileSync(process.execPath, ['src/cli.js', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  const report = JSON.parse(cli('direct', file, '--score', scoreFile, '--out', out));
  assert.deepEqual(await json(join(out, 'report.json')), report);
  assert.deepEqual(await json(join(out, 'score.json')), score);
  assert.equal((await json(join(out, 'motions.json'))).assets[0].plan.exactRotations, true);
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(await verify(join(out, 'review')), { verified: 4 });
  assert.ok(!report.sameDrawings.length);
  assert.equal(report.takes[1].holds[2], 105);
  const raw = await readFile(join(out, 'performances.glb'));
  assert.equal(hash(raw), report.output);
  assert.equal(raw.readUInt32LE(8), raw.length);
  assert.ok(!raw.includes('Guest'));
  const doc = clipWriter(raw).json;
  assert.deepEqual(doc.meshes, clipWriter(bytes).json.meshes);
  assert.equal(doc.animations.length, 4);
  const keys = doc.animations[1].channels.map((c) => c.target.node + ':' + c.target.path);
  assert.deepEqual(keys.sort(), ['1:rotation', '4:rotation', '4:translation']);
  const model = await loadModel(join(out, 'performances.glb'));
  const lookup = new Map(Array.from(model.nodeIndices, ([node, i]) => [i, node]));
  const wrist = lookup.get(1),
    prop = lookup.get(4);
  assert.notEqual(prop.parent, wrist);
  const qx = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  const qz = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 6);
  const hilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 3);
  for (const [clip, take] of report.takes.entries()) {
    const clock = timeline(model, plan({ clip, frames: 3 }));
    assert.equal(take.grip.samples, 2 * take.keys - 1);
    assert.ok(take.grip.gapMm < 0.1);
    assert.ok(take.grip.angleDeg < 0.05);
    for (const at of [0.5, 1, 0.5, 0, 0.25]) {
      clock.pose(at);
      const grip = prop.localToWorld(new Vector3(0.04, 0, 0));
      const palm = wrist.localToWorld(new Vector3(0, 0.03, 0.1));
      near(grip.distanceTo(palm), 0);
      near(
        prop
          .getWorldQuaternion(new Quaternion())
          .multiply(hilt)
          .normalize()
          .angleTo(wrist.getWorldQuaternion(new Quaternion()).multiply(rot).normalize()),
        0,
      );
      if (at === 0.5 && clip === 0) near(wrist.quaternion.clone().normalize().angleTo(qx), 0);
      if (at === 0.5 && clip === 1)
        near(wrist.quaternion.clone().normalize().angleTo(qx.clone().multiply(qz)), 0);
      if (at === 0.25 && clip === 1)
        near(
          wrist.quaternion
            .clone()
            .normalize()
            .angleTo(new Quaternion().slerp(qx, 0.5).multiply(new Quaternion().slerp(qz, 0.5))),
          0,
        );
      if (at === 0 && clip === 3)
        near(wrist.quaternion.clone().normalize().angleTo(new Quaternion().slerp(rot, 0.5)), 0);
    }
    clock.dispose();
  }
  assert.throws(() => cli('inspect', file, '--score', scoreFile), /--score needs direct/);
  await assert.rejects(direct(file, score, out), /already exists/);
});

test('midpoint drift fails the authored tolerance and leaves no partial directory', async (t) => {
  const { dir, file, out, score } = await setup(t);
  score.rate = 1;
  await assert.rejects(direct(file, score, out), /exceeded grip limits after reload/);
  assert.deepEqual(await readdir(dir), ['arm.glb']);
  delete score.prop.maxGapMm;
  delete score.prop.maxAngleDeg;
  const report = await direct(file, score, out);
  const baseline = report.takes[0];
  assert.equal(baseline.keys, 5);
  assert.ok(baseline.grip.gapMm > 1);
  assert.ok([0.125, 0.375, 0.625, 0.875].includes(baseline.grip.gapAt));
});

test('refinement adds only failing intervals and preserves the artist timing across takes', async (t) => {
  const { file, out, score } = await setup(t);
  score.rate = 40;
  score.prop.refine = 4;
  const result = await direct(file, score, out);
  const [base, accent] = result.takes;
  assert.equal(base.keys, 41);
  assert.equal(base.grip.refinements.length, 0);
  assert.ok(accent.keys > base.keys && accent.keys < 121);
  assert.ok(accent.grip.refinements[0].gapMm > score.prop.maxGapMm);
  assert.ok(accent.grip.gapMm <= score.prop.maxGapMm);
  assert.equal(accent.keys, base.keys + accent.grip.refinements.reduce((n, r) => n + r.added, 0));
  assert.equal(accent.holds[2], 105);
});

test('nonbinary beat times land exactly on saved keys at different sampling rates', async (t) => {
  const { file, out, score, dir } = await setup(t);
  delete score.match;
  score.actors.shift();
  score.actions[0].beats[2].at = 0.415;
  const first = await direct(file, score, out);
  score.rate = 180;
  const second = join(dir, 'higher');
  await direct(file, score, second);
  const motion = await json(join(out, 'motions.json'));
  assert.equal(motion.assets[0].motions[0].poses[2].at, Math.fround(0.415));
  assert.equal(first.takes[0].action, 'raise');
  for (const layer of ['lit', 'albedo', 'depth', 'mask', 'normal']) {
    const name = 'review/packs/cast/raise/accent/' + layer + '.png';
    assert.deepEqual(await readFile(join(out, name)), await readFile(join(second, name)));
  }
});

test('protect an impact time while sharing one gesture across selected actions', async (t) => {
  const { file, out, score } = await setup(t);
  score.actions[0].beats[2].sync = true;
  score.actions.push({ id: 'still', clip: 0, beats: score.actions[0].beats });
  const actor = score.actors[1];
  actor.layers[0].action = ['raise', 'lower'];
  actor.holds.start = 45;
  await assert.rejects(
    direct(file, score, out),
    /raise \/ accent moved synced beat pause from 120 to 105 ms/,
  );
  actor.holds.lift = 75;
  const { takes } = await direct(file, score, out);
  assert.deepEqual(takes[1].sync, [{ frame: 3, name: 'pause', atMs: 120 }]);
  assert.deepEqual(takes[1].holds, [45, 75, 105, 60, 60]);
  const g = clipWriter(await readFile(join(out, 'performances.glb'))).json;
  const wristSamples = (index) => {
    const anim = g.animations[index];
    const channel = anim.channels.find((c) => c.target.node === 1);
    return g.accessors[anim.samplers[channel.sampler].input].count;
  };
  assert.deepEqual([1, 3, 5].map(wristSamples), [121, 121, 3]);
});

test('permanent mounts preserve the measured handle in a second GLB with no prop animation', async (t) => {
  const { file, bytes, score, out } = await setup(t);
  score.prop.mounted = true;
  const result = await direct(file, score, out);
  assert.deepEqual(await readFile(file), bytes);
  const mounted = join(out, result.mounted.file);
  const raw = await readFile(mounted);
  assert.equal(result.mounted.sha256, hash(raw));
  const g = clipWriter(raw).json;
  assert.deepEqual(g.nodes[1].children, [4]);
  assert.equal(g.nodes[3].children, undefined);
  assert.equal(
    g.animations.some((a) => a.channels.some((c) => c.target.node === 4)),
    false,
  );
  const source = await loadModel(join(out, 'performances.glb'));
  const runtime = await loadModel(mounted);
  for (const take of result.takes) {
    const settings = plan({ clip: take.clip, frames: 2 });
    const clock = timeline(source, settings),
      play = timeline(runtime, settings);
    for (const time of [0, 0.25, 0.5, 2 / 3, 1]) {
      clock.pose(time);
      play.pose(time);
      const prop = runtime.scene.getObjectByName('Prop');
      assert.equal(prop.parent.name, 'WristR');
      const reference = source.scene.getObjectByName('Prop');
      for (const point of [
        [0, 0, 0],
        [0.04, 0, 0],
        [0, 0, 0.11],
      ]) {
        near(
          prop
            .localToWorld(new Vector3(...point))
            .distanceTo(reference.localToWorld(new Vector3(...point))),
          0,
        );
      }
    }
    play.dispose();
    clock.dispose();
  }
});

test('a locator, flexible object or separately moving part cannot masquerade as a rigid grip', async (t) => {
  const { file, bytes, score } = await setup(t, 'LINEAR', true);
  const model = await loadModel(file);
  const g = clipWriter(bytes).json;
  const { grip, takes } = compileScore(score, model, g);
  const check = (doc) => mountForPlayback(model, grip, doc, takes);
  const scenes = structuredClone(g);
  scenes.scenes.push(scenes.scenes[0]);
  assert.throws(() => check(scenes), /one scene/);
  const scaled = structuredClone(g);
  scaled.animations[0].channels[0].target.path = 'scale';
  assert.throws(() => check(scaled), /constant scales/);
  const only = structuredClone(g);
  only.animations[0].channels[0].target.node = 4;
  assert.throws(() => check(structuredClone(only)), /only moving/);
  score.prop.node = 'Glove';
  assert.throws(() => compileScore(score, model, g), /rigid mesh/);
  score.prop.node = 'Stand';
  assert.throws(() => compileScore(score, model, only), /separate animation/);
  const bare = { ...model, meshes: model.meshes.filter((m) => m.name !== 'Prop') };
  assert.throws(() => compileScore(score, bare, g), /rigid mesh/);
});

test(
  'Godot keeps both mount points together through live skeleton playback',
  { skip: !process.env.GODOT_BIN, timeout: 45000 },
  async (t) => {
    const { dir, file, out, score } = await setup(t, 'LINEAR', true);
    score.prop.mounted = true;
    await direct(file, score, out);
    await writeFile(join(dir, 'project.godot'), 'config_version=5\n');
    await writeFile(
      join(dir, 'play.gd'),
      `extends SceneTree
func _initialize():
    call_deferred("check")
func check():
    var doc=GLTFDocument.new()
    var state=GLTFState.new()
    if doc.append_from_file("res://result/mounted.glb",state)!=OK:
        quit(1)
        return
    var scene=doc.generate_scene(state)
    root.add_child(scene)
    var player=scene.find_children("*","AnimationPlayer",true,false)[0]
    var sk=scene.find_children("*","Skeleton3D",true,false)[0]
    var prop=scene.find_child("Prop",true,false)
    var joint=sk.find_bone("Wrist.R")
    var peak=0.0
    var ok=joint>=0 and prop.get_parent() is BoneAttachment3D
    var palm=Transform3D(Basis(Vector3.UP,deg_to_rad(30)),Vector3(0,.03,.1))
    var handle=Transform3D(Basis(Vector3.BACK,deg_to_rad(60)),Vector3(.04,0,0))
    var clips=player.get_animation_list()
    for take in clips:
        player.play(take)
        var travel=0.0
        var n=0
        var prev=Vector3.ZERO
        while player.is_playing():
            await process_frame
            var grip=sk.global_transform*sk.get_bone_global_pose(joint)*palm
            var tool=prop.global_transform*handle
            if n>0: travel+=prev.distance_to(grip.origin)
            prev=grip.origin
            n+=1
            for p in [Vector3.ZERO,Vector3.RIGHT*.1,Vector3.UP*.1]:
                peak=max(peak,(grip*p).distance_to(tool*p))
        ok=ok and travel>.1 and n>=55
    ok=ok and clips.size()==4 and peak<.000001
    print("Mount error, m: ",peak)
    if ok: print("GODOT_MOUNT_OK")
    scene.free()
    quit(0 if ok else 1)
`,
    );
    const log = execFileSync(
      process.env.GODOT_BIN,
      [
        '--headless',
        '--rendering-driver',
        'dummy',
        '--path',
        dir,
        '--script',
        'res://play.gd',
        '--fixed-fps',
        '60',
        '--quit-after',
        '350',
      ],
      { timeout: 30000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    assert.match(log, /GODOT_MOUNT_OK/);
  },
);

test('identical drawings are flagged even when holds differ, with no prop or trial required', async (t) => {
  const { file, out, score } = await setup(t);
  delete score.match;
  delete score.prop;
  score.actions.pop();
  score.actors[1].layers = [];
  const report = await direct(file, score, out);
  assert.deepEqual(report.sameDrawings, [
    { action: 'raise', actors: ['plain', 'accent'], sameTiming: false },
  ]);
  assert.equal(report.takes[0].grip, undefined);
  assert.equal((await readdir(out)).includes('match.html'), false);
});

test('layers restore unanimated joints and the separate prop even when capture throws', async (t) => {
  const { file, bytes, score } = await setup(t);
  const model = await loadModel(file);
  score.actors[1].layers.push({ node: 'Body', keys: { pause: [4, 8, 3] } });
  score.protect = [];
  const { takes, grip } = compileScore(score, model, clipWriter(bytes).json);
  const before = () => Array.from(model.nodeIndices.keys(), (n) => n.matrixWorld.toArray());
  const initial = before();
  assert.throws(
    () =>
      applyPose(model.scene, takes[1].layers, grip, 0.5, () => {
        assert.notDeepEqual(before(), initial);
        throw Error('stop sampling');
      }),
    /stop sampling/,
  );
  assert.deepEqual(before(), initial);
  grip.prop.scale.set(2, 1, 1);
  assert.throws(
    () => applyPose(model.scene, takes[1].layers, grip, 0.5, () => {}),
    /uniform positive/,
  );
});

test('score rejects ambiguous names, unknown cues, protected ancestry and invalid timing', async (t) => {
  const { file, bytes, score } = await setup(t);
  const model = await loadModel(file);
  const validate = (s) => compileScore(s, model, clipWriter(bytes).json);
  for (const change of [
    (s) => (s.source = 'stale'),
    (s) => (s.bad = 1),
    (s) => (s.rate = 300),
    (s) => (s.protect = null),
    (s) => (s.spriteMotion = 1),
    (s) => (s.actors = []),
    (s) => (s.actions[1].id = 'raise'),
    (s) => (s.actors[0].intent = ' '),
    (s) => (s.actors[1].layers[0].node = 'Body'),
    (s) => (s.actors[0].layers = [{ node: 'Prop', keys: { start: [0, 0, 0] } }]),
    (s) => (s.actors[1].layers = null),
    (s) => (s.actors[1].layers[0].action = 'missing'),
    (s) => (s.actors[0].holds = { mistake: 25 }),
    (s) => (s.actors[0].holds = { pause: 0 }),
    (s) => (s.actions[0].beats[1].at = 0),
    (s) => (s.actions[0].beats[0].name = 'pause'),
    (s) => (s.actions[0].beats[1].at = 0.5 - 1e-10),
    (s) => (s.actions[0].clip = 'bad'),
    (s) => (s.actions[0].beats = 'bad'),
    (s) => (s.actors[1].layers[0].keys = {}),
    (s) => (s.actors[1].layers[0].keys.end = [0, 1]),
    (s) => (s.actors[1].layers[0].keys.extra = [0, 0, 0]),
    (s) => (s.actors[1].layers[0].keys.pause = [200, 0, 0]),
    (s) => (s.match.actors[1] = 'plain'),
    (s) => (s.match.actions = [1]),
    (s) => (s.match.window = [1, 6]),
    (s) => (s.prop.hand = 'missing'),
    (s) => (s.prop.node = 'Body'),
    (s) => (s.prop.node = 'Foot'),
    (s) => (s.prop.maxGapMm = -1),
    (s) => (s.prop.handle = null),
    (s) => (s.plan.frames = 2),
    (s) => (s.prop.refine = 7),
    (s) => (s.prop.mounted = 'yes'),
    (s) => (s.actions[0].beats[0].sync = 'yes'),
    (s) => (s.actors[1].layers[0].action = []),
    (s) => (s.actors[1].layers[0].action = ['raise', 'raise']),
  ]) {
    const copy = structuredClone(score);
    change(copy);
    assert.throws(() => validate(copy), Error, String(change));
  }
  const original = clipWriter(bytes).json;
  original.nodes[1].matrix = [];
  assert.throws(() => compileScore(score, model, original), /TRS/);
  const other = clipWriter(bytes).json;
  other.nodes[2].name = 'Wrist.R';
  assert.throws(() => compileScore({ ...score, protect: [] }, model, other), /one authored node/);
  assert.throws(() => clipWriter(bytes.subarray(0, -4)), /aligned/);
});

test('a stepped clip cannot silently turn into a smooth curve', async (t) => {
  const { file, out, score } = await setup(t, 'STEP');
  await assert.rejects(direct(file, score, out), /continuous clip/);
});

test(
  'blind study restores no answer after shuffle and can hide timing, surfaces and endpoints',
  { skip: !process.env.PLAYWRIGHT_CORE, timeout: 45000 },
  async (t) => {
    const { file, out, score } = await setup(t);
    await direct(file, score, out);
    const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_CORE).href);
    const browser = await chromium.launch({
      channel: process.env.CHROME_CHANNEL || undefined,
      headless: true,
      args: [
        '--disable-gpu',
        '--disable-webgl',
        '--disable-extensions',
        '--disable-background-networking',
      ],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true, viewport: { width: 1250, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.goto(pathToFileURL(join(out, 'match.html')).href);
    await page.locator('#play:enabled').waitFor();
    assert.equal(await page.locator('canvas').count(), 3);
    assert.ok(await page.isHidden('#result'));
    assert.match(await page.locator('figcaption span').first().innerText(), /^2 \/ 5/);
    await page.check('#mono');
    await page.check('#equal');
    await page.selectOption('#angle', '6');
    await page.click('#play');
    await page.getByRole('button', { name: 'Replay' }).waitFor();
    assert.match(await page.locator('figcaption span').last().innerText(), /^4 \/ 5/);
    await page.click('#unsure');
    assert.match(await page.innerText('#answer'), /Uncertain/);
    assert.match(await page.innerText('#notes'), /Guest <\/script> \$&/);
    assert.ok(await page.isDisabled('#chooseA'));
    await page.click('#new');
    await page.locator('#chooseA:enabled').waitFor();
    assert.ok(await page.isHidden('#result'));
    assert.equal(await page.innerText('#notes'), '');
    await page.uncheck('#trim');
    assert.match(await page.locator('figcaption span').first().innerText(), /^1 \/ 5/);
    await page.click('#next');
    await page.click('#back');
    await page.click('#chooseA');
    assert.ok(await page.isVisible('#result'));
    assert.deepEqual(errors, []);
  },
);
