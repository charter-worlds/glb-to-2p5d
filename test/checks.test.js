import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { pinRecorder } from '../src/pins.js';
import { execFileSync } from 'node:child_process';
import { BoxGeometry } from 'three';
import { builder } from '../examples/case.js';
import { probe as runProbe } from '../src/probe.js';
import { loadModel } from '../src/model.js';
import { plan } from '../src/plan.js';
import { motionChecks } from '../src/checks.js';
import { render } from '../src/bake.js';
import { raster } from '../src/raster.js';
import { snapshot } from '../src/model.js';

const probe = (file, plan, out, checks) => runProbe(file, plan, out, { checks });

const near = (value, want, tol = 1e-6) =>
  assert.ok(Math.abs(value - want) < tol, value + ' vs ' + want);
const p = {
  clip: 'Motion',
  frames: 3,
  size: 48,
  pivot: [24, 24],
  pixelsPerMeter: 20,
  samples: 1,
  elevation: 0,
  sockets: [
    { name: 'deck', node: 'Deck' },
    { name: 'boot', node: 'Boot' },
    { name: 'slider', node: 'Slider' },
    { name: 'hand', node: 'Hand' },
    { name: 'prop', node: 'Prop' },
    { name: 'hilt', node: 'Prop', offset: [0.1, 0, 0] },
    { name: 'tip', node: 'Blade' },
    { name: 'left', node: 'Hand', offset: [-0.4, 0, 0] },
    { name: 'right', node: 'Hand', offset: [0.4, 0, 0] },
  ],
};
const plant = { kind: 'plant', name: 'slide', point: 'slider' };
const span = { kind: 'span', name: 'swing', base: 'hand', tip: 'tip' };
const grip = { kind: 'grip', name: 'grasp', hand: 'hand', handle: 'prop' };
const shift = { kind: 'shift', name: 'stance', point: 'slider', left: 'left', right: 'right' };

// The prop and the hand rotate independently. The moving deck has its own
// rotation as well as translation, and the small box slides out and back.
async function fixture(t) {
  const { json: g, attribute: a, finish } = builder();
  const box = new BoxGeometry(0.125, 0.125, 0.125);
  const attributes = {
    POSITION: a(box.attributes.position.array, 'VEC3', {
      min: [-0.0625, -0.0625, -0.0625],
      max: [0.0625, 0.0625, 0.0625],
    }),
    NORMAL: a(box.attributes.normal.array, 'VEC3'),
  };
  g.meshes = [{ primitives: [{ attributes, indices: a(box.index.array, 'SCALAR') }] }];
  g.nodes = [
    { name: 'Deck', children: [1] },
    { name: 'Boot', translation: [0.25, 0, 0] },
    { name: 'Slider', mesh: 0 },
    { name: 'Hand', children: [4] },
    { name: 'Blade', translation: [0.5, 0, 0] },
    { name: 'Prop' },
  ];
  g.scenes[0].nodes = [0, 2, 3, 5];
  const input = a(new Float32Array([0, 0.5, 1]), 'SCALAR', { min: [0], max: [1] });
  const samplers = [],
    channels = [];
  function add(node, path, rows) {
    const output = a(new Float32Array(rows.flat()), path === 'rotation' ? 'VEC4' : 'VEC3');
    const sampler = samplers.push({ input, output }) - 1;
    channels.push({ sampler, target: { node, path } });
  }
  const start = [0, 0, 0, 1],
    mid = [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    end = [0, 1, 0, 0];
  add(0, 'translation', [
    [0, 0, 0],
    [0, 0, 0.1],
    [0, 0, 0.2],
  ]);
  add(0, 'rotation', [start, mid, end]);
  add(2, 'translation', [
    [-0.1, -0.01, 0.1],
    [0.2, 0.02, 0.1],
    [-0.1, -0.01, 0.1],
  ]);
  add(3, 'rotation', [start, mid, end]);
  add(5, 'rotation', [start, start, end]);
  g.animations = [{ name: 'Motion', samplers, channels }];
  const dir = await mkdtemp(join(tmpdir(), 'checks-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'rig.glb');
  await writeFile(file, finish());
  return { dir, file };
}

test('plants report out-and-back motion, signed height and rotating deck space', async (t) => {
  const { file } = await fixture(t);
  const {
    checks: {
      tracks: [slide, deck, raw],
    },
  } = await probe(file, p, undefined, {
    tracks: [
      plant,
      { ...plant, name: 'board', point: 'boot', surface: 'deck' },
      { ...plant, name: 'world', point: 'boot' },
    ],
  });
  near(slide.samples[0].height, -0.01);
  near(slide.samples[1].height, 0.02);
  near(slide.samples[1].drift, 0.3);
  near(slide.samples[2].drift, 0);
  near(slide.samples[2].path, 0.6);
  near(deck.samples[2].path, 0);
  near(deck.samples[1].relative[0], 0.25);
  near(raw.samples[2].drift, Math.hypot(0.5, 0.2));
});

test('hand-relative offsets detect twist at zero gap, regrips reset, and linked nodes are flagged', async (t) => {
  const { file } = await fixture(t);
  const {
    checks: {
      tracks: [twist, offset, regrip, linked],
    },
  } = await probe(file, p, undefined, {
    tracks: [
      grip,
      { ...grip, name: 'far', handle: 'hilt' },
      { ...grip, name: 'second', handle: 'hilt', first: 2 },
      { ...grip, name: 'attached', handle: 'tip' },
    ],
  });
  assert.equal(twist.linked, false);
  near(twist.samples[1].gap, 0);
  // Angles derive from unit quaternions serialized as float32 in the clip.
  near(twist.samples[1].degrees, 90, 1e-5);
  near(offset.samples[1].gap, 0.1);
  near(offset.samples[1].drift, Math.SQRT2 * 0.1);
  near(offset.samples[2].drift, 0);
  near(regrip.samples[0].drift, 0);
  near(regrip.samples[1].degrees, 90, 1e-5);
  assert.equal(linked.linked, true);
  near(linked.samples[2].degrees, 0);
  near(linked.samples[2].drift, 0);
});

test('traces share the bake projection, follow the curved source and describe foreshortening', async (t) => {
  const { file } = await fixture(t);
  const {
    checks: {
      tracks: [swing, late],
      frames,
      subdivisions,
    },
  } = await probe(file, p, undefined, { tracks: [span, { ...span, name: 'later', first: 2 }] });
  const model = await loadModel(file);
  const { sockets } = render(model, plan(p));
  for (const [i, f] of frames.entries())
    for (const [j, xy] of f.tip.screen.entries())
      assert.deepEqual(xy, sockets[i * 8 + j].tip.slice(0, 2));
  assert.equal(swing.samples[0].arc, null);
  assert.equal(late.samples[0].arc, null);
  assert.deepEqual(late.samples[1], swing.samples[2]);
  assert.equal(frames[1].tip.via.length, subdivisions - 1);
  near(swing.samples[1].pixels[0], 0);
  near(swing.samples[1].pixels[2], 10);
  near(swing.samples[1].length, 0.5);
  near(swing.samples[1].arc, subdivisions * Math.sin(Math.PI / (4 * subdivisions)));
  near(swing.samples[1].chord, Math.SQRT1_2);
});

test('held and reversed poses distinguish playback compensation and source sampling', async (t) => {
  const { file } = await fixture(t);
  const poses = [
    { at: 1, holdMs: 80 },
    { at: 1, holdMs: 125 },
    { at: 0, holdMs: 10 },
  ];
  const {
    checks: {
      tracks: [slide, swing],
    },
  } = await probe(file, { ...p, poses, origin: [0.1, 0, 0], scale: 2 }, undefined, {
    tracks: [{ ...plant, travel: [0, 0, 2], floorY: -0.01 }, span],
  });
  near(slide.samples[0].height, -0.01);
  near(slide.samples[1].drift, 0.16);
  near(slide.samples[2].drift, 0.41);
  near(swing.samples[1].arc, 0);
  near(swing.samples[2].arc, 16 * Math.sin(Math.PI / 16));
  near(swing.samples[2].chord, 2);
});

test('stance is a horizontal projection, with no fraction for coincident supports', async (t) => {
  const { file } = await fixture(t);
  const {
    checks: {
      tracks: [stance, same],
    },
  } = await probe(file, p, undefined, {
    tracks: [shift, { ...shift, name: 'coincident', left: 'hand', right: 'prop' }],
  });
  near(stance.samples[0].fraction, 0.375);
  near(stance.samples[0].width, 0.8);
  near(stance.samples[0].offAxis, 0.1);
  near(stance.samples[1].offAxis, 0.2);
  assert.deepEqual(same.samples[1], { fraction: null, width: 0, offAxis: null });
});

test('vertex markers bind to the exact input and the CLI keeps the source sheets clean', async (t) => {
  const { dir, file } = await fixture(t);
  const cli = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, ['src/cli.js', ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  const { nodes, parts, sha256: source } = cli('inspect', file);
  assert.ok(nodes.includes('Blade'));
  assert.equal(parts[0].vertices, 24);
  const cfg = {
    source,
    vertices: [{ name: 'corner', part: 0, index: 0 }],
    tracks: [{ ...plant, point: 'corner', name: '</script> & $&' }, span],
  };
  for (const [name, value] of [
    ['plan', p],
    ['cfg', cfg],
  ])
    await writeFile(join(dir, name), JSON.stringify(value));
  const full = join(dir, 'full'),
    raw = join(dir, 'raw');
  const { checks, ...report } = cli(
    'probe',
    file,
    '--plan',
    join(dir, 'plan'),
    '--checks',
    join(dir, 'cfg'),
    '--out',
    full,
    '--pins',
  );
  const reference = await probe(file, p, raw);
  assert.deepEqual(report, JSON.parse(JSON.stringify(reference)));
  near(checks.frames[0].corner.xyz[0], -0.1 + 0.0625);
  near(checks.tracks[0].samples[1].drift, 0.3);
  for (const layer of ['source', 'sample', 'difference'])
    assert.deepEqual(
      await readFile(join(full, layer + '.png')),
      await readFile(join(raw, layer + '.png')),
    );
  assert.ok(!(await readFile(join(full, 'index.html'), 'utf8')).includes('</script> & $&'));
  const extract = async (dir) =>
    JSON.parse(
      (await readFile(join(dir, 'index.html'), 'utf8')).match(/id="pins">([\s\S]*?)<\/script>/)[1],
    );
  assert.equal(await extract(raw), null);
  const embedded = await extract(full);
  assert.equal(embedded.tiles.length, 3 * 8);
  const hits = inflateSync(Buffer.from(embedded.tiles[0], 'base64'));
  assert.equal(hits.readUInt32LE(0), 0);
  const pixel = 8 * (24 * 48 + 22);
  const face = hits.readUInt32LE(pixel) - 1;
  const b = hits.readUInt16LE(pixel + 4),
    c = hits.readUInt16LE(pixel + 6);
  const pin = {
    name: 'bootSkin',
    part: 0,
    triangle: face,
    weights: [65535 - b - c, b, c].map((x) => x / 65535),
  };
  const replay = await probe(file, p, undefined, {
    source,
    pins: [pin],
    tracks: [{ ...plant, point: pin.name }],
  });
  const first = replay.checks.frames[0].bootSkin;
  near(first.screen[0][0], 22.5, 1e-4);
  near(first.screen[0][1], 24.5, 1e-4);
  near(first.xyz[2], 0.1 + 0.0625);
  near(replay.checks.tracks[0].samples[1].drift, 0.3);
  assert.throws(() => cli('inspect', file, '--checks', join(dir, 'cfg')), /--checks needs probe/);
  assert.throws(
    () => cli('probe', file, '--plan', join(dir, 'plan'), '--pins'),
    /--pins needs probe and --out/,
  );
  await assert.rejects(runProbe(file, p, undefined, { pins: true }), /pins require --out/);
  await assert.rejects(
    probe(file, p, join(dir, 'fail'), { ...cfg, source: 'wrong' }),
    /exact source/,
  );
  assert.ok(!(await readdir(dir)).some((n) => n === 'fail' || n.startsWith('.sprite-')));
});

test('pins resolve the front surviving sample across nonindexed, omitted and masked parts', async (t) => {
  const { file } = await fixture(t);
  const model = await loadModel(file);
  const back = model.meshes[0],
    front = back.clone();
  front.geometry = back.geometry.toNonIndexed();
  front.material = back.material.clone();
  front.position.set(0, 0, 0.025);
  front.updateMatrixWorld(true);
  model.meshes = [back, back.clone(), front];
  const meshes = [back, front];
  const opts = plan({ ...p, samples: 2, edge: 'cutout' });
  const recorder = pinRecorder(model, meshes, opts);
  const tile = () => {
    const parts = meshes.map((m) => snapshot(m));
    const pixels = recorder.tile(
      (map) => raster(parts, opts, 0, { min: Infinity, max: -Infinity }, map).output.lit,
    );
    const hits = inflateSync(Buffer.from(recorder.data.tiles.at(-1), 'base64'));
    for (let i = 0; i < pixels.length / 4; i++)
      assert.equal(hits.readUInt32LE(i * 8) !== 0, pixels[i * 4 + 3] !== 0);
    const face = hits.readUInt32LE(8 * (24 * 48 + 24)) - 1;
    const part = recorder.data.parts.findLast((m) => m.start <= face);
    return { part: part.part, triangle: face - part.start };
  };
  const visible = tile();
  assert.equal(visible.part, 2);
  const cfg = {
    source: model.info.sha256,
    pins: [{ ...visible, name: 'visible', weights: [0.25, 0.25, 0.5] }],
    tracks: [{ ...plant, point: 'visible' }],
  };
  const checks = motionChecks(model, meshes, opts, cfg);
  for (let i = 0; i < 3; i++) checks.capture(meshes.map((m) => snapshot(m)));
  near(checks.finish({ times: [0, 0.5, 1] }).frames[1].visible.xyz[2], 0.0625 + 0.025);
  front.material.opacity = 0;
  front.material.alphaTest = 0.5;
  assert.equal(tile().part, 0);
});

test('reject malformed checks before sampling or renumbering an omitted part', async (t) => {
  const { file } = await fixture(t),
    model = await loadModel(file);
  const b = { name: 'corner', part: 0, index: 0 },
    base = { source: model.info.sha256, tracks: [plant] };
  const validate = (c, m = model.meshes) => motionChecks(model, m, plan(p), c);
  for (const bad of [
    null,
    [],
    { other: 0 },
    { vertices: null },
    { ...base, pins: [{ name: 'a', part: 0, triangle: 12, weights: [0, 0, 1] }] },
    { ...base, pins: [{ name: 'a', part: 0, triangle: 0, weights: [0, 0, 0.5] }] },
    { ...base, pins: [{ name: 'a', part: 0, triangle: 0, weights: [-1, 1, 1] }] },
    { tracks: [] },
    { tracks: [null] },
    { ...base, vertices: [{ ...b, index: 24 }] },
    { ...base, vertices: [{ ...b, name: 'prop' }] },
    { tracks: [span, span] },
    { tracks: [{ ...span, extra: true }] },
    { tracks: [{ ...plant, first: 0 }] },
    { tracks: [{ ...plant, last: 4 }] },
    { tracks: [{ ...plant, first: 2, last: 2 }] },
    { tracks: [{ ...plant, floorY: null }] },
    { tracks: [{ ...plant, travel: [1, 2] }] },
    { tracks: [{ ...plant, travel: [0, 0, 1], surface: 'deck' }] },
    { tracks: [{ ...plant, point: 'unknown' }] },
    { tracks: [{ ...span, tip: 'hand' }] },
    { ...base, vertices: [b], tracks: [{ ...grip, hand: 'corner' }] },
    { tracks: [{ ...plant, point: '__proto__' }] },
    { tracks: [{ ...span, kind: 'constructor' }] },
  ])
    assert.throws(() => validate(bad), Error);
  assert.throws(() => validate({ ...base, vertices: [b] }, []), /omitted part/);
  const controls = validate({ tracks: [grip] });
  model.scene.getObjectByName('Hand').matrixWorld.makeScale(-1, 1, 1);
  assert.throws(() => controls.capture([]), /reflected/);
  const huge = { geometry: { attributes: { position: { count: 3000000 } } } };
  assert.throws(() => pinRecorder({ meshes: [huge] }, [huge], p), /64 MiB/);
});

test(
  'offline pin follows the visible triangle, saves a replayable window and handles empty space',
  { skip: !process.env.PLAYWRIGHT_CORE, timeout: 45000 },
  async (t) => {
    const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_CORE).href);
    const { file, dir } = await fixture(t);
    const dest = join(dir, 'review');
    const options = { ...p, samples: 3 };
    const { source } = await runProbe(file, options, dest, {
      checks: { tracks: [span, grip, shift, { ...plant, first: 2 }] },
      pins: true,
    });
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
    const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 960 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(join(dest, 'index.html')).href);
    await page.locator('body[data-ready=true]').waitFor();
    assert.equal(await page.inputValue('#frame'), '2');
    assert.match(await page.innerText('#readout'), /^0.00 px/);
    await page.locator('#angles button').nth(2).click();
    assert.equal(await page.inputValue('#view'), 'left');
    assert.match(await page.innerText('#readout'), /^10.00 px/);
    await page.selectOption('#track', { index: 1 });
    await page.click('#other');
    assert.match(await page.innerText('#readout'), /90.00°/);
    await page.selectOption('#track', { index: 2 });
    assert.match(await page.innerText('#readout'), /stance/);
    await page.selectOption('#track', { index: 3 });
    await page.click('#prev');
    assert.match(await page.innerText('#readout'), /Outside/);
    await page.selectOption('#view', 'front');
    await page.selectOption('#zoom', '4');
    await page.check('#pinMode');
    const canvas = page.locator('#sample');
    await canvas.click({ position: { x: 2, y: 2 } });
    await page.getByText(/No surface here/).waitFor();
    assert.ok(await page.isHidden('#pinRange'));
    await canvas.click({ position: { x: 90, y: 98 } });
    await page.locator('#savePin').waitFor();
    await page.fill('#pinLast', '1');
    assert.ok(await page.isHidden('#savePin'));
    await page.fill('#pinLast', '2');
    await page.click('#pinPeak');
    assert.match(
      await page.innerText('#pinStats'),
      /300.00 mm horizontal drift · 30.00 mm vertical/,
    );
    const href = await page.getAttribute('#savePin', 'href');
    const cfg = JSON.parse(decodeURIComponent(href.split(',')[1]));
    assert.equal(cfg.source, source);
    const replay = await probe(file, options, undefined, cfg);
    near(replay.checks.frames[0].surface.screen[0][0], 22.5, 1e-4);
    near(replay.checks.tracks[0].samples[1].drift, 0.3);
    assert.equal(replay.checks.tracks[0].samples.length, 2);
    await page.click('#second');
    await canvas.click({ position: { x: 114, y: 94 } });
    await page.locator('#savePin').waitFor();
    const pair = JSON.parse(
      decodeURIComponent((await page.getAttribute('#savePin', 'href')).split(',')[1]),
    );
    assert.equal(pair.pins.length, 2);
    const result = await probe(file, options, undefined, pair);
    const [a, b] = result.checks.tracks[0].samples;
    near(a.gap, 0.02, 1e-5);
    near(a.pixels[0], 0.4, 1e-4);
    near(b.change, 0);
    assert.match(await page.innerText('#pinStats'), /20.00 mm apart/);
    await page.click('#second');
    assert.match(await page.innerText('#pinStats'), /horizontal drift/);
    await page.click('#next');
    assert.match(await page.innerText('#pinStats'), /Outside/);
    await page.uncheck('#pinMode');
    assert.ok(await page.isVisible('#checks'));
    const at = new URL(await page.getAttribute('#moment', 'href'), page.url());
    await page.goto(at.href);
    await page.locator('body[data-ready=true]').waitFor();
    assert.equal(await page.inputValue('#frame'), '3');
    assert.match(await page.innerText('#readout'), /300.00 mm horizontal drift/);
    await page.click('#locate');
    assert.equal(await page.inputValue('#zoom'), '12');
    assert.equal(await page.locator('#overlay circle').count(), 1);
    await page.uncheck('#guides');
    assert.equal(await page.locator('#overlay circle').count(), 0);
    assert.deepEqual(errors, []);
  },
);
