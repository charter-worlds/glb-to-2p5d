#!/usr/bin/env node
import { json } from './storage.js';
import { library, verify } from './library.js';
import { starter } from './recipe.js';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { bake } from './bake.js';
import { loadModel } from './model.js';

const version = createRequire(import.meta.url)('../package.json').version;
const help = `glb-to-2p5d ${version}
  glb-to-2p5d inspect <model.glb>
  glb-to-2p5d bake <model.glb> --out <new-directory> [--plan <plan.json>] [--sprite-motion]

  glb-to-2p5d recipe <model.glb> > library-source.json
  glb-to-2p5d library <recipe.json> --out <new-directory> [--reuse <old-library>]
  glb-to-2p5d verify <library-directory>

  -o, --out        New pack or library directory
  --reuse          Copy verified unchanged bakes from a previous library
  -p, --plan       Optional JSON settings
  --sprite-motion  Sprite Motion v3 project and eight animated PNGs
                   Requires a plan with a clip and at least two frames
  -h, --help       Print usage
  -v, --version    Print version

Offline, embedded GLB 2.0 only. Default 96px tile, 35 degrees, 8 directions.
Use inspect to check units and clip names. See examples/ for explicit plans.
Exit codes: 0 success, 1 input error, 2 runtime error. No partial success.`;
try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      'sprite-motion': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      reuse: { type: 'string' },
      out: { type: 'string', short: 'o' },
      plan: { type: 'string', short: 'p' },
    },
  });
  const [mode, file] = positionals;
  const spriteMotion = values['sprite-motion'];
  if (values.help) console.log(help);
  else if (values.version) console.log(version);
  else if (positionals.length !== 2) throw Error('Expected a command and a GLB path');
  else if (mode === 'library' && values.out && !values.plan && !spriteMotion && values.reuse !== '')
    console.log(JSON.stringify(await library(file, values.out, values.reuse)));
  else if (values.reuse !== undefined)
    throw Error('--reuse needs library and a previous directory');
  else if (mode === 'recipe' && !values.out && !values.plan && !spriteMotion)
    console.log(JSON.stringify(await starter(file), null, 2));
  else if (mode === 'verify' && !values.out && !values.plan && !spriteMotion)
    console.log(JSON.stringify(await verify(file)));
  else if (mode === 'inspect' && !values.out && !values.plan && !spriteMotion)
    console.log(JSON.stringify((await loadModel(file)).info, null, 2));
  else if (mode === 'bake' && values.out) {
    const options = values.plan ? await json(values.plan) : {};
    const m = await bake(file, values.out, options, { spriteMotion });
    console.log(
      JSON.stringify({
        out: values.out,
        directions: m.columns.length,
        frames: m.rows,
        warnings: m.source.warnings,
      }),
    );
  } else throw Error('Unknown command or invalid options');
} catch (e) {
  const runtime =
    ['EIO', 'EPERM', 'ENOSPC', 'EACCES', 'EMFILE', 'ENOMEM'].includes(e.code) ||
    e instanceof RangeError;
  const message = e instanceof SyntaxError ? 'Invalid JSON in model, plan or library' : e.message;
  console.error(
    JSON.stringify({
      code: runtime ? 'BAKE_RUNTIME' : 'INVALID_INPUT',
      message,
      hint: runtime
        ? 'Check write access and available resources'
        : 'Check the plan and run glb-to-2p5d --help',
      retryable: runtime,
    }),
  );
  process.exitCode = runtime ? 2 : 1;
}
