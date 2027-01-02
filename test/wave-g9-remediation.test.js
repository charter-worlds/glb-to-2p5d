import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BoxGeometry, BufferAttribute, Color, DataTexture, Mesh, MeshStandardMaterial } from 'three';
import { makeCase } from '../examples/case.js';
import { bake } from '../src/bake.js';
import { deliver, checkRuntime } from '../src/deliver.js';
import { library, verify } from '../src/library.js';
import { loadModel, snapshot } from '../src/model.js';
import { plan } from '../src/plan.js';
import { probe } from '../src/probe.js';
import { raster } from '../src/raster.js';

const rootDir = resolve(import.meta.dirname, '..');

async function working(t) {
  const dir = await mkdtemp(join(tmpdir(), 'glb-g9-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('[cdaea258] rasterizer litOnly fast path matches full-layer lit pixels bit-for-bit across maps and vertex RGBA', () => {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  geometry.computeTangents();
  const count = geometry.attributes.position.count;
  const rgba = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    rgba[i * 4] = 0.8;
    rgba[i * 4 + 1] = 0.6;
    rgba[i * 4 + 2] = 0.4;
    rgba[i * 4 + 3] = 0.9;
  }
  geometry.setAttribute('color', new BufferAttribute(rgba, 4));
  const tex = (bytes) => new DataTexture(new Uint8Array(bytes), 1, 1);
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    alphaTest: 0.5,
    map: tex([220, 180, 140, 255]),
    normalMap: tex([135, 130, 255, 255]),
    aoMap: tex([200, 200, 200, 255]),
    roughnessMap: tex([128, 128, 128, 255]),
    emissive: new Color(0.2, 0.1, 0.05),
    emissiveMap: tex([255, 128, 64, 255]),
    emissiveIntensity: 0.5,
  });
  const mesh = new Mesh(geometry, mat);
  const parts = [snapshot(mesh, true)];
  const p = plan({ size: 48, samples: 2, elevation: 0, pivot: [24, 24], normalMaps: true });
  const full = raster(parts, p, 0, { min: Infinity, max: -Infinity });
  const fast = raster(parts, p, 0, { min: Infinity, max: -Infinity }, undefined, { litOnly: true });

  assert.deepEqual(fast.bounds, full.bounds);
  assert.ok(fast.output.lit.equals(full.output.lit));
  assert.equal(fast.output.albedo, undefined);
  assert.equal(fast.distances, null);
});

test('[02d63926] bake reuses preloaded model without mutating warnings and library caches GLB across takes', async (t) => {
  const dir = await working(t);
  const src = join(dir, 'case.glb');
  await writeFile(src, await makeCase());
  const model = await loadModel(src);
  const initialWarnings = [...model.info.warnings];

  const out1 = join(dir, 'p1');
  const out2 = join(dir, 'p2');
  const fitPlan = { size: 65, pivot: [33, 47], samples: 1, pixelsPerMeter: 29 };
  const m1 = await bake(src, out1, fitPlan, { model });
  const m2 = await bake(src, out2, fitPlan, { model });
  assert.deepEqual(model.info.warnings, initialWarnings);
  assert.deepEqual(m1.files, m2.files);

  const recipe = join(dir, 'recipe.json');
  await writeFile(
    recipe,
    JSON.stringify({
      assets: [
        {
          id: 'case',
          source: 'case.glb',
          plan: fitPlan,
          motions: [
            { id: 'idle' },
            { id: 'open', clip: 0, frames: 2 },
          ],
        },
      ],
    }),
  );
  const libDir = join(dir, 'lib');
  const res = await library(recipe, libDir);
  assert.equal(res.baked, 2);
  assert.deepEqual(await verify(libDir), { verified: 2 });
});

test('[8c923093] deliver preserves charter metadata and turnaround.png for animated packs and omits turnaround.png for 1-row static packs', async (t) => {
  const dir = await working(t);
  const src = join(dir, 'case.glb');
  await writeFile(src, await makeCase());

  const fitPlan = { size: 65, pivot: [33, 47], samples: 1, pixelsPerMeter: 29 };
  // 1-row static pack
  const staticMaster = join(dir, 'static-master');
  const staticRuntime = join(dir, 'static-runtime');
  await bake(src, staticMaster, fitPlan);
  await deliver(staticMaster, staticRuntime);
  assert.equal((await checkRuntime(staticRuntime)).verified, 1);
  const sm = JSON.parse(await readFile(join(staticRuntime, 'manifest.json'), 'utf8'));
  assert.deepEqual(sm.charter, {
    kind: 'turnaround-8dir',
    strip: 'lit.png',
    directionOrder: 'cw',
    azimuthOffsetDeg: 0,
  });
  assert.equal(sm.files['turnaround.png'], undefined);

  // Multi-row animated pack
  const animMaster = join(dir, 'anim-master');
  const animRuntime = join(dir, 'anim-runtime');
  await bake(src, animMaster, { ...fitPlan, clip: 0, frames: 3 });
  await deliver(animMaster, animRuntime);
  assert.equal((await checkRuntime(animRuntime)).verified, 1);
  const am = JSON.parse(await readFile(join(animRuntime, 'manifest.json'), 'utf8'));
  assert.deepEqual(am.charter, {
    kind: 'turnaround-8dir',
    strip: 'turnaround.png',
    directionOrder: 'cw',
    azimuthOffsetDeg: 0,
  });
  assert.ok(am.files['turnaround.png']);

  // Missing manifest fails inventory check
  const emptyDir = join(dir, 'empty');
  await bake(src, emptyDir, fitPlan);
  await rm(join(emptyDir, 'manifest.json'));
  await assert.rejects(checkRuntime(emptyDir), /inventory/);

  // Parallel probe sheet export stays green
  const probeOut = join(dir, 'probe-out');
  const rep = await probe(src, { ...fitPlan, clip: 0, frames: 2 }, probeOut);
  assert.equal(rep.rows.length, 2);
});

test('[b8ae44ad][35c7c926][0b42fb49][e8872e26] offline HTML tools & CaseViewer enforce CSP, skip links, aria-live="off", keyboard controls, and reflow', async () => {
  for (const rel of [
    'src/viewer.html',
    'src/probe.html',
    'src/match.html',
    'src/rehearsal.html',
    'src/rig-view.html',
  ]) {
    const html = await readFile(join(rootDir, rel), 'utf8');
    assert.match(html, /http-equiv="Content-Security-Policy"/i, rel + ' missing CSP');
    assert.match(html, /default-src 'none'/, rel + ' missing default-src none');
    assert.match(html, /class="skip-link" href="#main-content"/, rel + ' missing skip-to-main');
    assert.match(html, /<main id="main-content">/, rel + ' missing #main-content');
    assert.match(html, /aria-live="off"/, rel + ' missing aria-live="off" on tick output');
    assert.match(html, /:focus-visible/, rel + ' missing :focus-visible style');
    assert.doesNotMatch(html, /(?:^|[\s;{])order:\s*-?\d+/, rel + ' CSS-reorders timeline slider');
  }
  const rigHtml = await readFile(join(rootDir, 'src/rig-view.html'), 'utf8');
  assert.doesNotMatch(rigHtml, /aside p\s*\{\s*display:\s*none/i);
  const rehearsalHtml = await readFile(join(rootDir, 'src/rehearsal.html'), 'utf8');
  assert.doesNotMatch(rehearsalHtml, /footer small\s*\{\s*display:\s*none/i);
  const probeHtml = await readFile(join(rootDir, 'src/probe.html'), 'utf8');
  assert.match(probeHtml, /tabindex="0"/);
  assert.match(probeHtml, /canvas\.onkeydown\s*=/);
  const matchHtml = await readFile(join(rootDir, 'src/match.html'), 'utf8');
  assert.match(matchHtml, /@media \(max-width: 640px\)/);

  const caseViewer = await readFile(join(rootDir, 'site/src/components/CaseViewer.astro'), 'utf8');
  assert.match(caseViewer, /<output for="pose" aria-live="off">/);
  assert.match(caseViewer, /grid-template-columns:repeat\(4,1fr\)/);
});

test('[6ebc5f72][1528a067][06abf3b0] THIRD_PARTY_NOTICES.md, ART.md, and package manifests stay in lockfile parity', async () => {
  const pkg = JSON.parse(await readFile(join(rootDir, 'package.json'), 'utf8'));
  assert.ok(pkg.files.includes('THIRD_PARTY_NOTICES.md'));
  assert.ok(pkg.files.includes('ART.md'));
  const sitePkg = JSON.parse(await readFile(join(rootDir, 'site/package.json'), 'utf8'));
  assert.equal(sitePkg.license, 'MIT');

  const notices = await readFile(join(rootDir, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  for (const rel of ['package-lock.json', 'site/package-lock.json']) {
    const lock = JSON.parse(await readFile(join(rootDir, rel), 'utf8'));
    for (const [pkgPath, meta] of Object.entries(lock.packages ?? {})) {
      const lic = String(meta.license ?? '');
      if (/\b(?:LGPL|MPL)\b/i.test(lic)) {
        const name = pkgPath.split('node_modules/').at(-1);
        assert.ok(notices.includes('`' + name + '`'), 'Missing notice for ' + name);
      }
    }
  }
  const art = await readFile(join(rootDir, 'ART.md'), 'utf8');
  for (const asset of ['docs/mark.svg', 'docs/turnaround.png', 'site/public/favicon.svg']) {
    assert.ok(art.includes('`' + asset + '`'));
  }
});
