import { execFileSync } from 'node:child_process';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { library } from '../../src/library.js';
import { bake } from '../../src/bake.js';
import { makeCase } from '../../examples/case.js';
import plan from '../../examples/case-plan.json' with { type: 'json' };

// Astro empties dist on each build. Use the CLI demo's real mesh and plan.
await mkdir('dist/example');
await writeFile('dist/example/case.glb', await makeCase());
await copyFile('../examples/case-plan.json', 'dist/example/case-plan.json');
await copyFile('../LICENSE', 'dist/example/LICENSE');
await bake('dist/example/case.glb', 'dist/example/pack', plan);
await copyFile('../examples/motions.json', 'dist/example/motions.json');
await library('dist/example/motions.json', 'dist/library');
execFileSync('tar', ['-czf', 'dist/case.tar.gz', '-C', 'dist', 'example']);
