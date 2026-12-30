import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { verify } from '../../src/library.js';
import { openRig, editorSkeleton } from '../../src/repose.js';

const root = resolve('site/dist/library');
assert.deepEqual(await verify(root), { verified: 3 });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--disable-gpu', '--disable-webgl'],
});
try {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push(r.url());
  });
  const file = pathToFileURL(resolve(root, 'index.html')).href;
  await page.goto(file + '#case/unlatch/main');
  const ready = () =>
    page.waitForFunction(() => {
      const flags = [...document.querySelectorAll('.flag')];
      return flags.length && flags.every((el) => el.textContent.includes(' / '));
    });
  await ready();
  const labels = () => page.locator('.flag').allTextContents();
  assert.match((await labels())[0], /^1 \/ 8/);
  await page.click('#pin');
  await page.click('[data-id="case/unlatch/smooth"]');
  await page.selectOption('#direction', '7');
  await page.click('#pivot');
  await ready();
  await page.click('#next');
  assert.equal((await labels()).length, 2);
  assert.match((await labels())[1], /^2 \/ 17/);
  await page.click('#prev');
  await page.selectOption('#sync', 'phase');
  assert.match(await page.textContent('#notice'), /Phase matched/);
  await page.getByRole('button', { name: 'Lid up · 9' }).click();
  const contact = await labels();
  assert.match(contact[0], /^5 \/ 8/);
  assert.match(contact[1], /^9 \/ 17/);
  await page.click('#play');
  await page.waitForFunction(() => document.querySelector('#play').textContent === 'Replay');
  assert.match((await labels())[1], /^17 \/ 17/);
  await page.click('#pin');
  await page.selectOption('#layer', 'normal');
  await ready();
  const project = page.getByRole('link', { name: 'Sprite Motion', exact: true });
  const relative = 'packs/case/unlatch/smooth/sprite-motion.project.json';
  const [opened] = await Promise.all([page.context().waitForEvent('page'), project.click()]);
  await opened.waitForLoadState();
  assert.equal(opened.url(), pathToFileURL(resolve(root, relative)).href);
  assert.match(await opened.textContent('body'), /sprite-motion.project/);
  await opened.close();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy project path' }).click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    resolve(root, relative).replaceAll('\\', '/'),
  );
  await page.fill('#search', 'CARGO hinge');
  assert.equal(await page.locator('.item').count(), 2);
  await page.selectOption('#tag', 'detail');
  assert.equal(await page.locator('.item').count(), 1);
  await page.fill('#search', 'missing');
  assert.equal(await page.locator('.item').count(), 0);
  await page.click('#clear');
  await page.click('[data-id="case/closed/main"]');
  assert.ok(await page.isDisabled('#play'));
  await page.setViewportSize({ width: 390, height: 840 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  // Serve only the public sample over loopback to exercise the hosted download.
  const files = new Map();
  for (const file of ['index.html', relative, 'packs/case/unlatch/smooth/lit.png'])
    files.set('/' + file, await readFile(resolve(root, file)));
  const server = createServer((req, res) => {
    const body = files.get(req.url);
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader(
      'Content-Type',
      req.url.endsWith('.html')
        ? 'text/html'
        : req.url.endsWith('.json')
          ? 'application/json'
          : 'image/png',
    );
    res.end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    const online = await browser.newPage();
    online.setDefaultTimeout(7000);
    await online.goto(
      'http://127.0.0.1:' + server.address().port + '/index.html#case/unlatch/smooth',
    );
    const [download] = await Promise.all([
      online.waitForEvent('download'),
      online.getByRole('link', { name: 'Sprite Motion', exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), 'case-unlatch-smooth.sprite-motion.project.json');
    assert.deepEqual(await readFile(await download.path()), files.get('/' + relative));
    await online.close();
  } finally {
    server.close();
  }
  const posePage = await browser.newPage({
    offline: true,
    viewport: { width: 390, height: 840 },
    acceptDownloads: true,
  });
  posePage.setDefaultTimeout(6500);
  posePage.on('pageerror', (e) => errors.push(e.message));
  await posePage.goto(pathToFileURL(resolve('site/dist/poses/index.html')).href);
  const field = (id) => posePage.locator('#' + id);
  await field('camera').selectOption('3');
  await field('zoom').selectOption('2');
  await field('next').click();
  await posePage.waitForFunction(() => document.getElementById('row').textContent === '1 / 7');
  await field('all').check();
  await posePage.waitForFunction(() => {
    const [shown, total] = document.getElementById('count').textContent.split(' / ').map(Number);
    return shown > 0 && shown === total;
  });
  await field('all').uncheck();
  assert.ok(await posePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const [saved] = await Promise.all([posePage.waitForEvent('download'), field('save').click()]);
  const character = JSON.parse(await readFile(await saved.path(), 'utf8')).characters[0];
  const rig = await openRig('site/dist/example/master');
  const pose = rig.sample({ view: 'back_left', row: 1, draw: false }).pose;
  assert.deepEqual(character.skeleton, JSON.parse(JSON.stringify(editorSkeleton(pose, rig.plan))));
  rig.dispose();
  await field('play').click();
  await posePage.waitForFunction(() => document.getElementById('row').textContent !== '1 / 7');
  await field('play').click();
  await posePage.close();
  assert.deepEqual(errors, []);
  console.log('Offline comparison, timing, pose downloads, filters and mobile layout passed');
} finally {
  await browser.close();
}
