import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { makeCase } from './case.js';
import { bake } from '../src/bake.js';

await mkdir('out', { recursive: true });
const root = await mkdtemp('out/case-');
await writeFile(root + '/case.glb', await makeCase());
await bake(root + '/case.glb', root + '/pack', {
  pivot: [48, 71],
  clip: 'Unlatch',
  frames: 8,
  loop: true,
  sockets: [{ name: 'handle', node: 'lid', offset: [0, 0.21, 0.36] }],
});
console.log('Open ' + root + '/pack/review.png');
