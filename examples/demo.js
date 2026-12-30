import { copyFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import casePlan from './case-plan.json' with { type: 'json' };
import { makeCase } from './case.js';
import { library } from '../src/library.js';
import { bake } from '../src/bake.js';

await mkdir('out', { recursive: true });
const root = await mkdtemp('out/case-');
await writeFile(root + '/case.glb', await makeCase());
await bake(root + '/case.glb', root + '/pack', casePlan);
await copyFile(new URL('./motions.json', import.meta.url), root + '/motions.json');
await library(root + '/motions.json', root + '/library');
console.log('Open ' + root + '/pack/review.png or ' + root + '/library/index.html');
