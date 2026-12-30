import { lstat, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

async function requireFresh(path) {
  try {
    await lstat(path);
  } catch (e) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
  throw Error('Output already exists. Choose a new directory.');
}

// A Windows reader can briefly hold the staged directory open. Retry only
// the final rename, checking the destination again after each wait.
export async function moveFresh(tmp, dir, move = rename, platform = process.platform) {
  const waits = [15, 40, 100, 200];
  for (let i = 0; ; i++) {
    await requireFresh(dir);
    try {
      return await move(tmp, dir);
    } catch (error) {
      if (
        platform !== 'win32' ||
        !['EPERM', 'EBUSY', 'EACCES'].includes(error.code) ||
        i === waits.length
      )
        throw error;
      await delay(waits[i]);
    }
  }
}

// Stage on the target volume. A failed batch never publishes earlier moves.
export async function stage(destination, write) {
  const dir = resolve(destination);
  await requireFresh(dir);
  await mkdir(dirname(dir), { recursive: true });
  const tmp = await mkdtemp(join(dirname(dir), '.sprite-'));
  try {
    const result = await write(tmp);
    await moveFresh(tmp, dir);
    return result;
  } catch (error) {
    await rm(tmp, { recursive: true, force: true });
    throw error;
  }
}

export async function json(file) {
  return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
}

// Paths in portable recipe files always start at the recipe, never the shell.
export async function inside(root, path, directory = false) {
  if (typeof path !== 'string') throw Error('Expected a relative path');
  const parts = path.replace(/^\.\//, '').split('/');
  let current = root;
  for (const [i, part] of parts.entries()) {
    if (!part || /[\\:\x00-\x1F]|[. ]$/.test(part)) throw Error('Invalid relative path: ' + path);
    current = join(current, part);
    const stat = await lstat(current);
    const dir = i < parts.length - 1 || directory;
    if (dir ? !stat.isDirectory() : !stat.isFile())
      throw Error('Expected a regular ' + (dir ? 'directory' : 'file') + ' at ' + path);
  }
  return current;
}
