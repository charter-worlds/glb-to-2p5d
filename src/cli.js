#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { bake } from './bake.js';
import { loadModel } from './model.js';

const version = createRequire(import.meta.url)('../package.json').version;
const help = `glb-to-2p5d ${version}
  glb-to-2p5d inspect <model.glb>
  glb-to-2p5d bake <model.glb> --out <new-directory> [--plan <plan.json>] [--sprite-motion]

  -o, --out        New pack directory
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
      out: { type: 'string', short: 'o' },
      plan: { type: 'string', short: 'p' },
    },
  });
  const [mode, file] = positionals;
  const spriteMotion = values['sprite-motion'];
  if (values.help) console.log(help);
  else if (values.version) console.log(version);
  else if (positionals.length !== 2) throw Error('Expected a command and a GLB path');
  else if (mode === 'inspect' && !values.out && !values.plan && !spriteMotion)
    console.log(JSON.stringify((await loadModel(file)).info, null, 2));
  else if (mode === 'bake' && values.out) {
    const options = values.plan
      ? JSON.parse((await readFile(values.plan, 'utf8')).replace(/^\uFEFF/, ''))
      : {};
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
  const message = e instanceof SyntaxError ? 'Invalid JSON in model or plan' : e.message;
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
