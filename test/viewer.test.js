import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeCase } from '../examples/case.js';
import { library } from '../src/library.js';
import { probe } from '../src/probe.js';

test(
  'offline motion probe scrubs the native sheets and centers all three panels on one pixel',
  { skip: !process.env.PLAYWRIGHT_CORE, timeout: 45000 },
  async (t) => {
    const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_CORE).href);
    const root = await mkdtemp(join(tmpdir(), 'motion-review-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const file = join(root, 'case.glb'),
      dest = join(root, 'probe');
    await writeFile(file, await makeCase());
    const data = await probe(file, { clip: 0, frames: 3, pivot: [48, 71], samples: 1 }, dest);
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, offline: true });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(join(dest, 'index.html')).href);
    await page.locator('body[data-ready=true]').waitFor();
    await page.selectOption('#view', 'front_left');
    await page.selectOption('#zoom', '1');
    assert.equal((await page.locator('#sample').boundingBox()).width, 96);
    await page.click('#play');
    await page.getByRole('button', { name: 'Play', exact: true }).waitFor();
    assert.equal(await page.innerText('#count'), 'Frame 3 / 3');
    assert.equal(+(await page.innerText('#delta')), data.rows[2].views.front_left.changedPixels);
    assert(await page.isDisabled('#focus'));
    await page.click('#prev');
    assert.equal(+(await page.innerText('#delta')), data.rows[1].views.front_left.changedPixels);
    await page.click('#focus');
    assert.equal((await page.locator('#sample').boundingBox()).width, 96 * 12);
    const panels = await page
      .locator('figure div')
      .evaluateAll((nodes) => nodes.map((n) => [n.scrollLeft, n.scrollTop]));
    assert.deepEqual(panels, [panels[0], panels[0], panels[0]]);
    assert(panels[0].some((v) => v > 0));
    const moment = new URL(await page.getAttribute('#moment', 'href'), page.url());
    await page.goto(moment.href);
    await page.locator('body[data-ready=true]').waitFor();
    assert.equal(await page.inputValue('#zoom'), '12');
    assert.equal(await page.inputValue('#view'), 'front_left');
    const crop = await page
      .locator('figure div')
      .first()
      .evaluate((el) => [el.scrollLeft, el.scrollTop]);
    assert.deepEqual(crop, panels[0]);
    await page.click('#prev');
    assert.equal(await page.innerText('#count'), 'Frame 1 / 3');
    assert.deepEqual(errors, []);
  },
);

test(
  'offline studio keeps references clean, measures exact pixels and follows each held drawing',
  { skip: !process.env.PLAYWRIGHT_CORE, timeout: 45000 },
  async (t) => {
    const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_CORE).href);
    const root = await mkdtemp(join(tmpdir(), 'sprite-proof-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const recipe = join(root, 'recipe.json');
    await writeFile(join(root, 'case.glb'), await makeCase());
    const poses = [
      { at: 0, holdMs: 120 },
      { at: 0.75, holdMs: 65 },
      { at: 1, holdMs: 180 },
    ];
    await writeFile(
      recipe,
      JSON.stringify({
        assets: [
          {
            id: 'prop',
            source: 'case.glb',
            spriteMotion: true,
            plan: { pivot: [48, 71], samples: 1 },
            motions: [
              { id: 'open', take: 'a', clip: 0, poses, markers: [{ name: 'Check', frame: 2 }] },
              {
                id: 'open',
                take: 'b',
                clip: 0,
                poses: [{ at: 0, holdMs: 65 }, { at: 0.75, holdMs: 120 }, poses[2]],
              },
            ],
          },
        ],
      }),
    );
    const output = join(root, 'review');
    await library(recipe, output);
    const browser = await chromium.launch({
      channel: process.env.CHROME_CHANNEL || undefined,
      headless: true,
      args: ['--disable-gpu', '--disable-webgl', '--disable-extensions'],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 830 },
      offline: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(join(output, 'index.html')).href);
    await page.getByRole('button', { name: /Check · 2/ }).click();
    await page.waitForFunction(() => document.querySelector('.flag').innerText.includes('65 ms'));
    await page.selectOption('#zoom', '4');
    const work = page.locator('.viewport canvas');
    assert.equal((await work.boundingBox()).width, 384);
    await page.locator('#proof').click();
    const ref = page.locator('.proof canvas');
    assert.equal((await ref.boundingBox()).width, 288);
    const initial = await work.screenshot(),
      clean = await ref.screenshot();
    await page.locator('#onion').click();
    assert.ok(!(await work.screenshot()).equals(initial));
    assert.ok((await ref.screenshot()).equals(clean));
    await page.locator('#directions').click();
    const views = page.locator('.lineup button');
    assert.equal(await views.count(), 8);
    await views.nth(7).click();
    assert.equal(await page.locator('#direction').inputValue(), '7');
    assert.ok(
      (await page.getByRole('link', { name: 'Animated PNG' }).getAttribute('href')).endsWith(
        'front_right.png',
      ),
    );
    await page.locator('#prev').click();
    assert.match(await page.locator('.flag').textContent(), /120 ms/);
    await page.locator('#pin').click();
    await page.locator('#items .item').last().click();
    assert.match(await page.locator('#notice').innerText(), /Different timing/);
    await page.locator('#time').evaluate((el) => {
      el.value = '250';
      el.dispatchEvent(new Event('input'));
    });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.flag').length === 2 &&
        Array.from(document.querySelectorAll('.flag')).every((el) =>
          el.textContent.includes(' ms'),
        ),
    );
    const flags = await page.locator('.flag').allTextContents();
    assert.equal(flags.length, 2);
    assert.notEqual(flags[0], flags[1]);
    const moment = new URL(await page.getAttribute('#moment', 'href'), page.url());
    await page.goto(moment.href);
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.flag').length === 2 &&
        Array.from(document.querySelectorAll('.flag')).every((el) =>
          el.textContent.includes(' ms'),
        ),
    );
    assert.equal(await page.inputValue('#direction'), '7');
    assert.deepEqual(await page.locator('.flag').allTextContents(), flags);
    assert.equal(await page.innerText('#play'), 'Play');
    assert.deepEqual(errors, []);
  },
);
