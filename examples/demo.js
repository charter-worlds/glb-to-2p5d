import { copyFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import casePlan from './case-plan.json' with { type: 'json' };
import caseScore from './case-score.json' with { type: 'json' };
import { makeCase } from './case.js';
import { library } from '../src/library.js';
import { review } from '../src/review.js';
import { deliver } from '../src/deliver.js';
import { bake } from '../src/bake.js';
import { probe } from '../src/probe.js';
import { hash } from '../src/model.js';
import { direct } from '../src/direct.js';
import { rehearse } from '../src/rehearse.js';
import passage from './case-passage.json' with { type: 'json' };

await mkdir('out', { recursive: true });
const root = await mkdtemp('out/case-');
const bytes = await makeCase();
await writeFile(root + '/case.glb', bytes);
await bake(root + '/case.glb', root + '/pack', casePlan);
await bake(root + '/case.glb', root + '/master', casePlan, { keepRig: true });
await review(root + '/master', root + '/poses');
await deliver(root + '/master', root + '/runtime');
console.log('Inspect the rig and save a Sprite Motion pose in ' + root + '/poses/index.html');
await probe(
  root + '/case.glb',
  {
    ...casePlan,
    sockets: [...casePlan.sockets, { name: 'hinge', node: 'lid' }],
  },
  root + '/probe',
  {
    pins: true,
    checks: { tracks: [{ name: 'Lid swing', kind: 'span', base: 'hinge', tip: 'handle' }] },
  },
);
await copyFile(new URL('./motions.json', import.meta.url), root + '/motions.json');
await library(root + '/motions.json', root + '/library');
const score = { ...caseScore, source: hash(bytes) };
await direct(root + '/case.glb', score, root + '/takes');
await rehearse(root + '/case.glb', { ...passage, source: hash(bytes) }, root + '/rehearsal');
console.log('Play both continuous takes in ' + root + '/rehearsal/index.html');
console.log('Compare the lid takes in ' + root + '/takes/review/index.html');
console.log('Open ' + root + '/pack/review.png or ' + root + '/library/index.html');
console.log('Pin a point on the moving lid in ' + root + '/probe/index.html');
