import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import casePlan from './case-plan.json' with { type: 'json' };
import { makeCase } from './case.js';
import { bake } from '../src/bake.js';

await mkdir('out', { recursive: true });
const root = await mkdtemp('out/case-');
await writeFile(root + '/case.glb', await makeCase());
await bake(root + '/case.glb', root + '/pack', casePlan);
console.log('Open ' + root + '/pack/review.png');
