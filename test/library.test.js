import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtemp,
  readFile,
  writeFile,
  readdir,
  rename,
  rm,
  mkdir,
  symlink,
  copyFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCase } from '../examples/case.js';
import { bake } from '../src/bake.js';

import { library, verify } from '../src/library.js';
import { parseRecipe, checkId } from '../src/recipe.js';
import { readPack } from '../src/pack.js';
import { hash } from '../src/model.js';

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'library space '));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'case.glb'), await makeCase());
  const plan = { size: 65, pivot: [33, 47], samples: 1, pixelsPerMeter: 29 };
  const move = { id: 'open', clip: 'Unlatch', frames: 4, loop: true };
  const asset = { id: 'case', kind: 'prop', plan, source: 'case.glb', motions: [move] };
  const recipe = { title: 'Loading bay', assets: [asset] };
  const save = () => writeFile(join(root, 'set.json'), '\uFEFF' + JSON.stringify(recipe));
  await save();
  return {
    root,
    asset,
    move,
    recipe,
    save,
    read: async (path) => JSON.parse(await readFile(join(root, path), 'utf8')),
  };
}

function cli(...args) {
  const p = spawnSync(process.execPath, ['src/cli.js', ...args], {
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(p.status, 0, p.stderr);
  return JSON.parse(p.stdout);
}

test('library is portable, ordered and reproducible, with motion and static packs', async (t) => {
  const { root, asset, recipe, save, read } = await setup(t);
  asset.tags = ['Cargo'];
  asset.motions[0].spriteMotion = true;
  asset.motions.push({ id: 'idle' }, { id: 'open', take: 'slow', clip: 0, frames: 5 });
  recipe.title = 'Case </script> & "lid"';
  await save();
  const out = join(root, 'build');
  const result = cli('library', join(root, 'set.json'), '-o', out);
  assert.equal(result.baked, 3);
  const index = await read('build/library.json');
  assert.deepEqual(
    index.entries.map((x) => x.id),
    ['case/idle/main', 'case/open/main', 'case/open/slow'],
  );
  const [, main, alt] = index.entries;
  assert.equal(main.clipIndex, 0);
  assert.equal(alt.clipIndex, 0);
  assert.equal(main.spriteMotion, true);
  assert.equal(main.status, 'unreviewed');
  assert.deepEqual(main.pivot, [33, 47]);
  assert.equal((await read('build/' + main.path + '/sprite-motion.project.json')).version, 3);
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.ok(!html.includes('Case </script>'));
  assert.ok(!html.includes(root));
  await rename(out, join(root, 'moved'));
  assert.equal(cli('verify', join(root, 'moved')).verified, 3);
  asset.motions.reverse();
  await save();
  const again = cli('library', join(root, 'set.json'), '-o', out, '--reuse', join(root, 'moved'));
  assert.equal(again.reused, 3);
  assert.deepEqual(await read('build/library.json'), index);
  assert.equal(await readFile(join(out, 'index.html'), 'utf8'), html);
});

test('review belongs to a revision, while relabeling and moving a GLB preserve it', async (t) => {
  const { root, asset, move, save, read } = await setup(t);
  const build = async (name, old) => {
    await save();
    const counts = await library(join(root, 'set.json'), join(root, name), old && join(root, old));
    const [entry] = (await read(name + '/library.json')).entries;
    return { counts, entry };
  };
  const { entry } = await build('first');
  asset.name = 'Spare parts';
  asset.tags = ['KIT', 'kit'];
  await rename(join(root, 'case.glb'), join(root, 'new name.glb'));
  asset.source = './new name.glb';
  move.approved = entry.revision;
  move.note = 'Checked at 1x';
  move.markers = [{ name: 'Lid up', frame: 3 }];
  const ok = await build('second', 'first');
  assert.equal(ok.counts.reused, 1);
  assert.equal(ok.entry.status, 'approved');
  assert.deepEqual(ok.entry.markers, move.markers);
  move.markers[0].frame = 5;
  await assert.rejects(build('bad', 'second'), /beyond the final frame/);
  assert.deepEqual(ok.entry.tags, ['kit']);
  assert.equal(ok.entry.name, asset.name);
  move.frames++;
  const next = await build('third', 'second');
  assert.equal(next.counts.baked, 1);
  assert.equal(next.entry.status, 'changed');
  assert.notEqual(next.entry.revision, entry.revision);
  delete move.approved;
  move.rejected = next.entry.revision;
  const no = await build('fourth', 'third');
  assert.equal(no.entry.status, 'rejected');
  const model = await readFile(join(root, asset.source));
  model.write('Another', model.indexOf('Unlatch'));
  await writeFile(join(root, asset.source), model);
  move.clip = 0;
  const replaced = await build('last', 'fourth');
  assert.notEqual(replaced.entry.source, entry.source);
  assert.equal(replaced.entry.status, 'changed');
  assert.equal(replaced.entry.clip, 'Another');
  assert.equal((await read('second/library.json')).entries[0].status, 'approved');
});

test('import only pack payloads, reject mixed framing and leave no partial library', async (t) => {
  const { root, asset, save, read } = await setup(t);
  const out = join(root, 'catalog'),
    path = join(root, 'input');
  const run = async () => {
    await save();
    return library(join(root, 'set.json'), out);
  };
  await bake(
    join(root, 'case.glb'),
    path,
    { ...asset.plan, clip: 0, frames: 3 },
    { spriteMotion: true },
  );
  await writeFile(join(path, 'private.txt'), 'unrelated');
  asset.motions.push({ id: 'z', pack: 'input' });
  asset.plan.pivot = [32, 48];
  await assert.rejects(run, /Different pivot/);
  const files = await readdir(root);
  assert.ok(!files.some((x) => x.startsWith('.sprite-') || x === 'catalog'));
  asset.plan.pivot = [33, 47];
  const counts = await run();
  assert.equal(counts.imported, 1);
  const { entries } = await read('catalog/library.json');
  const dest = join(out, entries[1].path);
  assert.equal(entries[1].spriteMotion, true);
  assert.ok(!(await readdir(dest)).includes('private.txt'));
  await rm(path, { recursive: true });
  assert.deepEqual(await verify(out), { verified: 2 });
  await assert.rejects(run, /already exists/);
  await writeFile(join(dest, 'motion/front.png'), 'changed');
  await assert.rejects(verify(out), /Changed pack file: motion\/front/);
  await rm(join(dest, 'motion/front.png'));
  await assert.rejects(verify(out), /ENOENT/);
});

test('corrupt inputs, mismatched metadata and edited reuse copies are rejected', async (t) => {
  const { root, asset, read } = await setup(t);
  const out = join(root, 'out'),
    file = join(root, 'set.json');
  await library(file, out);
  const {
    entries: [entry],
  } = await read('out/library.json');
  const folder = join(out, entry.path);
  const manifest = await read('out/' + entry.path + '/manifest.json');
  async function bad(change, pattern) {
    const copy = structuredClone(manifest);
    change(copy);
    await writeFile(join(folder, 'manifest.json'), JSON.stringify(copy));
    await assert.rejects(readPack(folder), pattern);
  }
  await bad((m) => {
    m.files['../other'] = 'oops';
  }, /inventory/);
  await bad((m) => {
    m.columns.reverse();
  }, /manifest/);
  await bad((m) => {
    m.animation.times[1] = 0;
  }, /timing/);
  await bad((m) => {
    m.plan.clip = 4;
  }, /clip/);
  await bad((m) => {
    delete m.plan.clip;
  }, /clip/);
  await bad((m) => {
    m.pivot[0]++;
  }, /projection/);
  const lit = join(folder, 'lit.png');
  await copyFile(join(folder, 'review.png'), lit);
  const digest = hash(await readFile(lit));
  await bad((m) => {
    m.files['lit.png'] = digest;
  }, /dimensions/);
  await writeFile(join(folder, 'manifest.json'), JSON.stringify(manifest));
  await assert.rejects(library(file, join(root, 'b'), out), /Changed pack file/);
  await writeFile(join(out, 'index.html'), 'edited');
  await assert.rejects(verify(out), /Changed library file/);
  asset.motions[0].clip = 'unknown';
  await writeFile(file, JSON.stringify({ assets: [asset] }));
  await assert.rejects(library(file, join(root, 'b')), /case\/open\/main/);
  assert.ok(!(await readdir(root)).some((x) => x.startsWith('.sprite-') || x === 'b'));
});

test('portable references and safe IDs are required on every platform', async (t) => {
  const { root, asset, save, move } = await setup(t);
  const run = async () => {
    await save();
    return library(join(root, 'set.json'), join(root, 'target'));
  };
  for (const value of [
    '../from.glb',
    '/abs.glb',
    'C:/case.glb',
    'a\\file.glb',
    'a./b',
    '././case.glb',
  ]) {
    asset.source = value;
    await assert.rejects(run, /relative path/);
  }
  await mkdir(join(root, 'folder'));
  await symlink(
    join(root, 'folder'),
    join(root, 'via'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  asset.source = 'via/case.glb';
  await assert.rejects(run, /regular directory/);
  asset.source = 'folder';
  await assert.rejects(run, /regular file/);
  asset.source = 'case.glb';
  const valid = () => parseRecipe({ assets: [asset] });
  for (const id of ['CON', 'aux', '../foo', 'a/', 'a.b', 'com9', '', 'a'.repeat(49)]) {
    move.id = id;
    assert.throws(valid, /Invalid/);
  }
  assert.throws(() => checkId('../x/y'), /portable/);
  assert.throws(() => checkId(3), /portable/);
  move.id = 'cut';
  for (const mutation of [
    { markers: [{ name: 'First', frame: 0 }] },
    { markers: [{ name: '', frame: 1 }] },
    { approved: 'yes' },
    { rejected: 'x' },
    { spriteMotion: 1 },
    { pack: 'b' },
    { tag: 'run' },
    { tags: [false] },
    { tags: 'a' },
    { note: '' },
    { source: 3 },
    { take: 'NUL' },
  ])
    assert.throws(() =>
      parseRecipe({ assets: [{ ...asset, motions: [{ ...move, ...mutation }] }] }),
    );
  for (const bad of [
    [],
    { format: '2' },
    { assets: [] },
    { assets: [asset, asset] },
    { assets: [{ ...asset, plan: { frames: 8 } }] },
    { assets: [{ ...asset, spriteMotion: 'yes' }] },
    { assets: [{ ...asset, motions: [move, move] }] },
  ])
    assert.throws(() => parseRecipe(bad));
});

test('CLI scaffolds a recipe beside the source and reports structured errors', async (t) => {
  const { root } = await setup(t);
  const recipe = cli('recipe', join(root, 'case.glb'));
  const asset = recipe.assets[0];
  assert.equal(asset.source, 'case.glb');
  assert.equal(asset.motions[0].clip, 0);
  assert.equal(asset.motions[0].note, 'Unlatch');
  assert.equal(parseRecipe(recipe).jobs.length, 1);
  const p = spawnSync(process.execPath, ['src/cli.js', 'verify', root, '--reuse', root], {
    encoding: 'utf8',
  });
  assert.equal(p.status, 1);
  assert.equal(JSON.parse(p.stderr).code, 'INVALID_INPUT');
});

test('reuse reads an older index without markers and reports altered indices', async (t) => {
  const { root, read } = await setup(t);
  const source = join(root, 'set.json'),
    out = join(root, 'old');
  await library(source, out);
  const index = await read('old/library.json');
  const checks = await read('old/checksums.json');
  const write = async () => {
    const data = JSON.stringify(index);
    await writeFile(join(out, 'library.json'), data);
    checks['library.json'] = hash(data);
    await writeFile(join(out, 'checksums.json'), JSON.stringify(checks));
  };
  const [entry] = index.entries;
  delete entry.markers;
  await write();
  const result = await library(source, join(root, 'again'), out);
  assert.equal(result.reused, 1);
  assert.deepEqual((await read('again/library.json')).entries[0].markers, []);
  entry.frames++;
  await write();
  await assert.rejects(verify(out), /differs from pack/);
  entry.path = 'missing';
  await write();
  await assert.rejects(verify(out), /duplicate library path/);
  index.format = 'future';
  await write();
  await assert.rejects(verify(out), /Invalid library index/);
});
