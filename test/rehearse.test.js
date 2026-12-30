import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Group, Quaternion, Vector3 } from 'three';
import sharp from 'sharp';
import { hash, loadModel, timeline, snapshot } from '../src/model.js';
import { plan } from '../src/plan.js';
import { raster } from '../src/raster.js';
import { builder, makeCase } from '../examples/case.js';
import { contacts } from '../src/plant.js';
import { rehearse } from '../src/rehearse.js';
import { json } from '../src/storage.js';

async function setup(t) {
  const d = await mkdtemp(join(tmpdir(), 'rehearse-'));
  t.after(() => rm(d, { recursive: true, force: true }));
  const source = join(d, 'case.glb'),
    output = join(d, 'result'),
    raw = await makeCase();
  await writeFile(source, raw);
  const keys = [
    { ms: 0, pose: 'closed' },
    { ms: 320, pose: 'ajar' },
    { ms: 700, pose: 'look', stop: true },
    { ms: 1000, pose: 'ajar' },
    { ms: 1800, pose: 'look', turn: { lid: [30, 0, 0] } },
    { ms: 2200, pose: 'closed' },
  ];
  const score = {
    source: hash(raw),
    title: 'Door </script> $&',
    durationMs: 2200,
    fps: 30,
    rate: 60,
    views: ['front'],
    loop: true,
    plan: {
      size: 64,
      pivot: [32, 45],
      pixelsPerMeter: 23,
      samples: 1,
      sockets: [{ node: 'lid', name: 'hinge' }],
    },
    poses: {
      closed: { clip: 0, at: 0 },
      ajar: { clip: 'Unlatch', at: 0.18 },
      look: { clip: 0, at: 0.5 },
    },
    chapters: [
      { ms: 0, label: 'Start' },
      { ms: 1000, label: 'Second look' },
    ],
    takes: [{ person: 'one', style: 'early', keys }],
  };
  return { d, raw, source, output, score };
}

test('rehearse exports one real clip across page boundaries and trimmed drawings reproduce the full tile', async (t) => {
  const { d, raw, source, output, score } = await setup(t);
  const path = join(d, 'score.json');
  await writeFile(path, JSON.stringify(score));
  const log = execFileSync(
    process.execPath,
    ['src/cli.js', 'rehearse', source, '--score', path, '--out', output],
    { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  assert.equal(JSON.parse(log).drawings, 66);
  const report = await json(join(output, 'report.json'));
  assert.deepEqual(await json(join(output, 'score.json')), score);
  assert.deepEqual(await readFile(source), raw);
  const model = await loadModel(join(output, 'rehearsal.glb'));
  assert.equal(report.output, model.info.sha256);
  assert.equal(model.animations[0].duration, Math.fround(2.2));
  const file = await readFile(join(output, 'index.html'), 'utf8');
  const data = JSON.parse(
    file.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1],
  );
  assert.equal(data.title, score.title);
  const { pages, frames } = data.takes[0].sheets[0];
  assert.equal(frames.length, 66);
  assert.equal(pages.length, 2);
  const clock = timeline(model, plan({ clip: 0, exactRotations: true })),
    settings = plan(score.plan);
  for (const i of [0, 21, 34, 54, 63, 64, 65]) {
    const [page, left, top, width, height, dx, dy] = frames[i];
    const image = await readFile(join(output, pages[page]));
    assert.equal(hash(image), report.files[pages[page]]);
    const tile = await sharp(image)
      .extract({ left, top, width, height })
      .extend({
        left: dx,
        top: dy,
        right: 64 - width - dx,
        bottom: 64 - height - dy,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .raw()
      .toBuffer();
    clock.pose(Math.fround(i / 30));
    const ref = raster(
      model.meshes.map((m) => snapshot(m)),
      settings,
      0,
      { min: Infinity, max: -Infinity },
    );
    assert.deepEqual(tile, ref.output.lit);
    const q = model.scene.getObjectByName('lid').quaternion;
    if (i === 21 || i === 54)
      assert.ok(
        q.angleTo(
          new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / (i === 21 ? 3 : 6)),
        ) < 1e-6,
      );
  }
  clock.dispose();
  await assert.rejects(rehearse(source, score, output), /already exists/);
});

test('chronology, shared framing, anchors and IDs fail before a partial output becomes visible', async (t) => {
  const { d, source, output, score } = await setup(t);
  for (const change of [
    (s) => (s.source = 'other'),
    (s) => (s.fps = 0),
    (s) => (s.title = null),
    (s) => (s.bad = 1),
    (s) => (s.views = ['front', 'front']),
    (s) => (s.loop = 1),
    (s) => (s.takes[0].keys.at(-1).pose = 'ajar'),
    (s) => (s.chapters[1].ms = 0),
    (s) => (s.plan.clip = 0),
    (s) => (s.rate = 10),
    (s) => (s.poses.look.at = 4),
    (s) => (s.poses.look.clip = 'bad'),
    (s) => (s.takes[0].keys[1].ms = 700),
    (s) => (s.takes[0].keys[1].turn = { lid: [181, 0, 0] }),
    (s) => (s.root = '404'),
    (s) => (s.takes[0].keys[2].position = [0, 1, 1]),
    (s) => (s.takes[0].keys[0].ms = 5),
    (s) => (s.takes[0].keys[3].pose = 'x'),
    (s) => (s.takes[0].person = '../'),
    (s) => (s.takes[0].keys[1].stop = 1),
    (s) => s.takes.push(s.takes[0]),
    (s) => (s.takes[0].legs = [{ upper: 'lid', lower: 'lid', foot: 'lid' }]),
    (s) =>
      s.takes[0].keys.forEach((k) => {
        k.pose = 'closed';
        delete k.turn;
      }),
    (s) => (s.plan.pixelsPerMeter = 200),
  ]) {
    const copy = structuredClone(score);
    change(copy);
    await assert.rejects(rehearse(source, copy, output), Error, String(change));
  }
  assert.deepEqual(await readdir(d), ['case.glb']);
});

function legFixture() {
  const pelvis = new Group(),
    a = new Group(),
    b = new Group(),
    c = new Group();
  pelvis.add(a);
  a.add(b);
  b.add(c);
  b.position.y = c.position.y = -0.45;
  pelvis.position.y = 0.84;
  const find = (id) => ({ a, b, c })[id];
  const leg = {
    upper: 'a',
    lower: 'b',
    foot: 'c',
    pole: [0, 0, 1],
    at: [0, 0, 0],
    steps: [{ from: 120, to: 480, at: [0, 0, 0.15], lift: 0.07, turn: 20 }],
  };
  return { pelvis, b, c, find, leg };
}
test('a moving, rotated pelvis preserves a support through lift, travel and a second landing', () => {
  const { pelvis, b, c, find, leg } = legFixture();
  const support = contacts(leg, find, 600);
  for (const ms of [600, 0, 120, 300, 450, 300, 480]) {
    pelvis.position.x = ms / 10000;
    pelvis.rotation.y = ms / 2000;
    pelvis.updateMatrixWorld(true);
    support.solve(ms);
    const pos = c.getWorldPosition(new Vector3());
    assert.ok(
      Math.abs(
        pos.y - (ms === 300 ? 0.07 : ms === 450 ? 0.07 * 16 * (11 / 12) ** 2 * (1 / 12) ** 2 : 0),
      ) < 1e-6,
    );
    assert.ok(
      Math.abs(
        pos.z -
          (ms === 300
            ? 0.075
            : ms === 450
              ? 0.15 * (11 / 12) ** 2 * (3 - 22 / 12)
              : ms >= 480
                ? 0.15
                : 0),
      ) < 1e-6,
    );
    assert.ok(b.getWorldPosition(new Vector3()).z > 0);
    assert.equal(support.target(ms).planted, ms <= 120 || ms >= 480);
    if (ms >= 480)
      assert.ok(
        c
          .getWorldQuaternion(new Quaternion())
          .angleTo(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 9)) < 1e-6,
      );
  }
  assert.throws(() => contacts({ ...leg, pole: [0, 0, 0] }, find, 600), /Invalid leg/);
  assert.throws(
    () => contacts({ ...leg, steps: [...leg.steps, ...leg.steps] }, find, 600),
    /overlapping/,
  );
  assert.throws(() => contacts({ ...leg, at: [0, 0] }, find, 600), /XYZ/);
  pelvis.position.y = 1.1;
  pelvis.updateMatrixWorld(true);
  assert.throws(() => support.solve(0), /out of reach/);
});

test('a new GLB retains world foot targets through subframes when the torso translates', async (t) => {
  const { source, score, output } = await setup(t);
  const { json: g, attribute, finish } = builder();
  const pos = attribute(new Float32Array([-0.1, 0, 0, 0.1, 0, 0, 0, 0.15, 0]), 'VEC3', {
    min: [-0.1, 0, 0],
    max: [0.1, 0.15, 0],
  });
  g.meshes = [{ primitives: [{ attributes: { POSITION: pos } }] }];
  g.nodes = [
    { name: 'body', mesh: 0, translation: [0, 0.84, 0], children: [1] },
    { name: 'a', children: [2] },
    { name: 'b', translation: [0, -0.45, 0], children: [3] },
    { name: 'c', translation: [0, -0.45, 0] },
  ];
  g.scenes[0].nodes = [0];
  g.animations = [
    {
      name: 'sway',
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
      samplers: [
        {
          input: attribute(new Float32Array([0, 1]), 'SCALAR', { min: [0], max: [1] }),
          output: attribute(new Float32Array([0, 0.84, 0, 0.05, 0.82, 0]), 'VEC3'),
        },
      ],
    },
  ];
  const bytes = finish();
  await writeFile(source, bytes);
  const { leg } = legFixture();
  leg.sole = {
    points: [
      [0, 0, 0.2],
      [0, 0, -0.08],
    ],
    y: 0,
    toleranceMm: 0.3,
  };
  const data = {
    ...score,
    loop: false,
    source: hash(bytes),
    root: 'body',
    poses: { base: { clip: 0, at: 0 }, over: { clip: 0, at: 1, turn: { body: [0, 12, 0] } } },
    plan: { ...score.plan, sockets: [] },
    rate: 120,
    takes: [
      {
        person: 'a',
        style: 'one',
        legs: [leg],
        keys: [
          { ms: 0, pose: 'base' },
          { ms: 400, pose: 'over' },
          { ms: 900, pose: 'over', position: [0.03, 0.81, 0.12] },
          { ms: 2200, pose: 'base' },
        ],
      },
    ],
  };
  leg.steps[0].roll = 25;
  await assert.rejects(rehearse(source, data, output), /sole at/);
  leg.steps[0].roll = 4;
  await assert.rejects(rehearse(source, { ...data, loop: true }, output), /loop would jump/);
  const result = await rehearse(source, data, output);
  assert.ok(result.clips[0].soleSamples > 1000 && result.clips[0].maxPenetrationMm < 0.3);
  assert.ok(result.clips[0].planted > 300 && result.clips[0].maxMm < 0.5);
  const model = await loadModel(join(output, 'rehearsal.glb')),
    clock = timeline(model, plan({ clip: 0 }));
  clock.pose(0.9);
  assert.ok(
    model.scene
      .getObjectByName('c')
      .getWorldPosition(new Vector3())
      .distanceTo(new Vector3(0, 0, 0.15)) < 1e-6,
  );
  clock.dispose();
});

test(
  'long review keeps the same instant, offers blind transfer, and follows each strip into the next',
  { skip: !process.env.PLAYWRIGHT_CORE, timeout: 45000 },
  async (t) => {
    const { source, score, output } = await setup(t);
    score.views.push('left');
    const common = score.takes[0];
    score.takes = ['one', 'two'].flatMap((person) =>
      ['early', 'late'].map((style) => ({ ...common, person, style, note: 'Case </script>' })),
    );
    await rehearse(source, score, output);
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
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(join(output, 'index.html')).href);
    const ready = () => page.locator('#play:enabled').waitFor();
    await ready();
    assert.equal(await page.title(), score.title);
    await page.getByText('Second look').click();
    await page.selectOption('#angle', '1');
    await ready();
    assert.match(await page.innerText('#stamp'), /^1.00 s/);
    await page.selectOption('#mode', 'style');
    await ready();
    assert.equal(await page.locator('figcaption span:not(.mark)').last().innerText(), 'Two');
    await page.selectOption('#mode', 'person');
    await ready();
    await page.selectOption('#pick0', '1');
    await ready();
    await page.check('#native');
    await page.check('#trail');
    await page.check('#mono');
    await page.uncheck('#loop');
    await page.selectOption('#speed', '1.5');
    await page.click('#play');
    await page.getByRole('button', { name: 'Replay' }).waitFor();
    await page.click('#prev');
    await page.click('#next');
    await page.selectOption('#mode', 'blind');
    await ready();
    await page.click('#swap');
    await ready();
    await page.click('#unsure');
    assert.match(await page.innerText('#response'), /Uncertain.*Case <\/script>/);
    await page.click('#again');
    await ready();
    assert.equal(await page.innerText('#response'), '');
    assert.deepEqual(errors, []);
  },
);
