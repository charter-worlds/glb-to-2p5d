import assert from 'node:assert/strict';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { moveFresh } from '../src/storage.js';

const busy = Object.assign(Error('directory in use'), { code: 'EPERM' });

async function files(t) {
  const dir = await mkdtemp(join(tmpdir(), 'move-fresh-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const src = join(dir, 'prepared');
  await writeFile(src, 'new take');
  return [src, join(dir, 'output')];
}

test('Windows retries a transient lock without rerunning the export', async (t) => {
  const [src, dest] = await files(t);
  let tries = 0;
  await moveFresh(
    src,
    dest,
    async (a, b) => {
      if (++tries === 1) throw busy;
      return rename(a, b);
    },
    'win32',
  );
  assert.equal(tries, 2);
  assert.equal(await readFile(dest, 'utf8'), 'new take');
});

test('a destination created during the retry is preserved', async (t) => {
  const [src, dest] = await files(t);
  let tries = 0;
  const blocked = async () => {
    tries++;
    await writeFile(dest, 'other take');
    throw busy;
  };
  await assert.rejects(moveFresh(src, dest, blocked, 'win32'), /already exists/);
  assert.equal(tries, 1);
  assert.equal(await readFile(dest, 'utf8'), 'other take');
});

test('permanent locks are bounded and unrelated errors propagate immediately', async (t) => {
  const [src, dest] = await files(t);
  for (const [platform, code, expected] of [
    ['win32', 'EBUSY', 5],
    ['win32', 'EXDEV', 1],
    ['linux', 'EPERM', 1],
  ]) {
    let tries = 0;
    const fail = async () => {
      tries++;
      throw Object.assign(Error('locked'), { code });
    };
    await assert.rejects(moveFresh(src, dest, fail, platform), { code });
    assert.equal(tries, expected);
  }
});

test('an invalid destination fails before a move can touch the staged file',async t=>{
  const [src,dest]=await files(t);
  await assert.rejects(moveFresh(src,dest+'\0bad'),{code:'ERR_INVALID_ARG_VALUE'});
  assert.equal(await readFile(src,'utf8'),'new take');
});
