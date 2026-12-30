import { execFileSync } from 'node:child_process';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { library } from '../../src/library.js';
import { bake } from '../../src/bake.js';
import { review } from '../../src/review.js';
import { deliver } from '../../src/deliver.js';
import { rehearse } from '../../src/rehearse.js';
import { hash } from '../../src/model.js';
import score from '../../examples/case-passage.json' with { type: 'json' };
import { makeCase } from '../../examples/case.js';
import plan from '../../examples/case-plan.json' with { type: 'json' };

// Astro empties dist on each build. Use the CLI demo's real mesh and plan.
await mkdir('dist/example');
const source = await makeCase();
await writeFile('dist/example/case.glb', source);
await copyFile('../examples/case-plan.json', 'dist/example/case-plan.json');
await copyFile('../LICENSE', 'dist/example/LICENSE');
await bake('dist/example/case.glb', 'dist/example/pack', plan);
await bake('dist/example/case.glb', 'dist/example/master', plan, { keepRig: true });
await review('dist/example/master', 'dist/poses');
await deliver('dist/example/master', 'dist/example/runtime');
const passage = { ...score, source: hash(source) };
await writeFile('dist/example/passage.json', JSON.stringify(passage, null, 2) + '\n');
await rehearse('dist/example/case.glb', passage, 'dist/rehearsal');
await copyFile('../examples/motions.json', 'dist/example/motions.json');
await library('dist/example/motions.json', 'dist/library');
execFileSync('tar', ['-czf', 'dist/case.tar.gz', '-C', 'dist', 'example']);
