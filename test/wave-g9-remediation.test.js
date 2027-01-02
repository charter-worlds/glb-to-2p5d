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

function contrastRatio(hexA, hexB) {
  const lum = (hex) => {
    const clean = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(clean.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function pickHex(source, pattern, label) {
  const match = source.match(pattern);
  assert.ok(match, 'Missing CSS color match for ' + label);
  return match[1];
}

test('[e8872e26] dark control and card borders meet WCAG 2.2 SC 1.4.11 >= 3.0:1 contrast', async () => {
  const pairs = [];
  const check = (label, fg, bg) => {
    const ratio = contrastRatio(fg, bg);
    pairs.push([label, fg, bg, ratio]);
    assert.ok(ratio >= 3.0, `${label}: ${fg} vs ${bg} is ${ratio.toFixed(2)}:1 (< 3.0:1)`);
  };

  const viewer = await readFile(join(rootDir, 'src/viewer.html'), 'utf8');
  const vLine = pickHex(viewer, /--line:\s*(#[0-9a-f]{6})/i, 'viewer --line');
  const vBase = pickHex(viewer, /--base:\s*(#[0-9a-f]{6})/i, 'viewer --base');
  const vPanel = pickHex(viewer, /--panel:\s*(#[0-9a-f]{6})/i, 'viewer --panel');
  const vPlateBg = pickHex(viewer, /\.plate\s*\{[^}]*background-color:\s*(#[0-9a-f]{6})/i, 'viewer .plate bg');
  assert.match(viewer, /\.plate\s*\{[^}]*border:\s*1px solid var\(--line\)/);
  const vActiveBg = pickHex(viewer, /\.item\[aria-current='true'\]\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'viewer active item bg');
  const vActiveBorder = pickHex(viewer, /\.item\[aria-current='true'\]\s*\{[^}]*border-color:\s*(#[0-9a-f]{6})/i, 'viewer active item border');
  check('viewer --line vs --base', vLine, vBase);
  check('viewer --line vs --panel', vLine, vPanel);
  check('viewer .plate border vs bg', vLine, vPlateBg);
  check('viewer active item border vs bg', vActiveBorder, vActiveBg);

  const rehearsal = await readFile(join(rootDir, 'src/rehearsal.html'), 'utf8');
  const rLine = pickHex(rehearsal, /--line:\s*(#[0-9a-f]{6})/i, 'rehearsal --line');
  const rBg = pickHex(rehearsal, /body\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'rehearsal body bg');
  const rFigBg = pickHex(rehearsal, /figure\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'rehearsal figure bg');
  const rCtrlBorder = pickHex(rehearsal, /button,\s*select\s*\{[^}]*border:\s*1px solid\s*(#[0-9a-f]{6})/i, 'rehearsal ctrl border');
  const rCtrlBg = pickHex(rehearsal, /button,\s*select\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'rehearsal ctrl bg');
  assert.match(rehearsal, /#chapters button\s*\{[^}]*border-top:\s*2px solid var\(--line\)/);
  check('rehearsal --line/#chapters border vs body bg', rLine, rBg);
  check('rehearsal --line vs figure bg', rLine, rFigBg);
  check('rehearsal button/select border vs bg', rCtrlBorder, rCtrlBg);

  const probeHtml = await readFile(join(rootDir, 'src/probe.html'), 'utf8');
  const pLine = pickHex(probeHtml, /--line:\s*(#[0-9a-f]{6})/i, 'probe --line');
  const pBg = pickHex(probeHtml, /body\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'probe body bg');
  const pFigBg = pickHex(probeHtml, /figure\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'probe figure bg');
  const pCtrlBorder = pickHex(probeHtml, /button,\s*select\s*\{[^}]*border:\s*1px solid\s*(#[0-9a-f]{6})/i, 'probe ctrl border');
  const pCtrlBg = pickHex(probeHtml, /button,\s*select\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'probe ctrl bg');
  check('probe --line vs body bg', pLine, pBg);
  check('probe --line vs figure bg', pLine, pFigBg);
  check('probe button/select border vs bg', pCtrlBorder, pCtrlBg);

  const matchHtml = await readFile(join(rootDir, 'src/match.html'), 'utf8');
  const mEdge = pickHex(matchHtml, /--edge:\s*(#[0-9a-f]{6})/i, 'match --edge');
  const mGround = pickHex(matchHtml, /--ground:\s*(#[0-9a-f]{6})/i, 'match --ground');
  const mFigBg = pickHex(matchHtml, /figure\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'match figure bg');
  const mLastBg = pickHex(matchHtml, /figure:last-child\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'match figure:last-child bg');
  const mCtrlBorder = pickHex(matchHtml, /select,\s*button\s*\{[^}]*border:\s*1px solid\s*(#[0-9a-f]{6})/i, 'match ctrl border');
  const mCtrlBg = pickHex(matchHtml, /select,\s*button\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'match ctrl bg');
  check('match --edge vs --ground', mEdge, mGround);
  check('match --edge vs figure bg', mEdge, mFigBg);
  check('match --edge vs figure:last-child bg', mEdge, mLastBg);
  check('match select/button border vs bg', mCtrlBorder, mCtrlBg);

  const rigHtml = await readFile(join(rootDir, 'src/rig-view.html'), 'utf8');
  const gBg = pickHex(rigHtml, /body\{background:(#[0-9a-f]{6})/i, 'rig body bg');
  const gSecBorder = pickHex(rigHtml, /section\{[^}]*border-block:1px solid\s*(#[0-9a-f]{6})/i, 'rig section border');
  const gCtrlBorder = pickHex(rigHtml, /button,select\{[^}]*border:1px solid\s*(#[0-9a-f]{6})/i, 'rig ctrl border');
  const gCtrlBg = pickHex(rigHtml, /button,select\{[^}]*background:(#[0-9a-f]{6})/i, 'rig ctrl bg');
  check('rig section border vs body bg', gSecBorder, gBg);
  check('rig button/select border vs bg', gCtrlBorder, gCtrlBg);

  const caseViewer = await readFile(join(rootDir, 'site/src/components/CaseViewer.astro'), 'utf8');
  const cvFigBorder = pickHex(caseViewer, /figure\s*\{[^}]*border:1px solid\s*(#[0-9a-f]{6})/i, 'CaseViewer figure border');
  const cvFigBg = pickHex(caseViewer, /figure\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'CaseViewer figure bg');
  const cvCtrlBorder = pickHex(caseViewer, /button,select\s*\{[^}]*border:1px solid\s*(#[0-9a-f]{6})/i, 'CaseViewer ctrl border');
  const cvCtrlBg = pickHex(caseViewer, /button,select\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'CaseViewer ctrl bg');
  const cvChoiceBorder = pickHex(caseViewer, /\.choices button\s*\{[^}]*border-color:\s*(#[0-9a-f]{6})/i, 'CaseViewer choice border');
  const cvChoiceBg = pickHex(caseViewer, /\.choices button\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i, 'CaseViewer choice bg');
  check('CaseViewer figure border vs bg', cvFigBorder, cvFigBg);
  check('CaseViewer button/select border vs bg', cvCtrlBorder, cvCtrlBg);
  check('CaseViewer choice button border vs bg', cvChoiceBorder, cvChoiceBg);

  const darkCss = (await readFile(join(rootDir, 'site/src/styles/starlight-custom.css'), 'utf8')).split(":root[data-theme='light']")[0];
  const sHairline = pickHex(darkCss, /--sl-color-hairline:\s*(#[0-9a-f]{6})/i, 'starlight dark hairline');
  const sHairlineLight = pickHex(darkCss, /--sl-color-hairline-light:\s*(#[0-9a-f]{6})/i, 'starlight dark hairline-light');
  const sBg = pickHex(darkCss, /--sl-color-bg:\s*(#[0-9a-f]{6})/i, 'starlight dark bg');
  const sGray5 = pickHex(darkCss, /--sl-color-gray-5:\s*(#[0-9a-f]{6})/i, 'starlight dark gray-5');
  const sGray6 = pickHex(darkCss, /--sl-color-gray-6:\s*(#[0-9a-f]{6})/i, 'starlight dark gray-6');
  const ecBrd = pickHex(darkCss, /--ec-brdCol:\s*(#[0-9a-f]{6})/i, 'expressive-code dark border');
  const ecBg = pickHex(darkCss, /--ec-codeBg:\s*(#[0-9a-f]{6})/i, 'expressive-code dark bg');
  check('starlight dark hairline vs bg', sHairline, sBg);
  check('starlight dark hairline vs gray-6', sHairline, sGray6);
  check('starlight dark hairline-light vs gray-5', sHairlineLight, sGray5);
  check('expressive-code dark border vs code bg', ecBrd, ecBg);

  assert.equal(pairs.length, 23);
});
