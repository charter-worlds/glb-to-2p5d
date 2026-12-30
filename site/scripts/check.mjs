import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkRuntime } from '../../src/deliver.js';

const dist = 'site/dist';
const site = new URL('https://charter-worlds.github.io/glb-to-2p5d/');
const get = (name) => readFileSync(join(dist, name));
const pages = readdirSync(dist, { recursive: true }).filter((name) => name.endsWith('index.html'));
assert(pages.length >= 8 && pages.includes('index.html'));
assert(get('pagefind/pagefind.js').length > 1000);
assert(get('case.tar.gz').length > 0);
assert.equal((await checkRuntime(join(dist, 'example/runtime'))).verified, 1);
assert.equal(get('poses/index.html').toString().includes('Save Sprite Motion pose'), true);
for (const name of pages) {
  const html = get(name).toString();
  const current = new URL(name.replaceAll('\\', '/'), site);
  for (const [, path] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const url = new URL(path, current);
    if (url.origin !== site.origin) continue;
    assert(url.pathname.startsWith(site.pathname), 'Outside project base ' + path);
    const target = url.pathname.slice(site.pathname.length);
    assert(
      existsSync(join(dist, target, url.pathname.endsWith('/') ? 'index.html' : '')),
      name + ' -> ' + path,
    );
  }
}
const pack = JSON.parse(get('example/pack/manifest.json'));
assert.deepEqual(pack.pivot, [48, 71]);
assert.equal(pack.rows, 8);
assert.equal(pack.sockets.length, 64);
assert.equal(pack.animation.name, 'Unlatch');
for (const [name, digest] of Object.entries(pack.files)) {
  assert.equal(
    createHash('sha256')
      .update(get('example/pack/' + name))
      .digest('hex'),
    digest,
  );
}
console.log(pages.length, 'pages, internal links, Pagefind and example verified');
