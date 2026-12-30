#!/usr/bin/env node
import { paintPlan } from './paint.js';
import { json } from './storage.js';
import { library, verify } from './library.js';
import { starter } from './recipe.js';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { bake } from './bake.js';
import { loadModel } from './model.js';
import { probe } from './probe.js';
import { direct } from './direct.js';
import { rehearse } from './rehearse.js';
import { openRig, poseProject, rebake } from './repose.js';
import { attach } from './attach.js';
import { review } from './review.js';
import { deliver, checkRuntime } from './deliver.js';

const version = createRequire(import.meta.url)('../package.json').version;
const help = `glb-to-2p5d ${version}
  glb-to-2p5d inspect <model.glb>
  glb-to-2p5d direct <model.glb> --score <score.json> --out <new-directory>
  glb-to-2p5d rehearse <model.glb> --score <passage.json> --out <new-directory>
  glb-to-2p5d probe <model.glb> --plan <plan.json> [--checks <checks.json>] [--out <new-directory> [--pins]]
  glb-to-2p5d bake <model.glb> --out <new-directory> [--plan <plan.json>] [--sprite-motion] [--keep-rig]
  glb-to-2p5d rebake <rig-pack> --out <new-directory> [--drive <curves.json>] [--sprite-motion]
  glb-to-2p5d keys <rig-pack>
  glb-to-2p5d pose <rig-pack> --out <new-directory> [--row <index> | --at <seconds> | --key <index> [--track <index>]] [--view <direction>] [--drive <curves.json>]
  glb-to-2p5d review <rig-pack> --out <new-directory>
  glb-to-2p5d attach <rig-pack> --project <saved-project.json> --out <new-directory> [--weapon <id>] [--name <prefix>] [--tip-depth <metres>]
  glb-to-2p5d deliver <pack> --out <new-directory>
  glb-to-2p5d deliver <library> --approved-only --out <new-directory>
  glb-to-2p5d verify <delivery> --runtime

  glb-to-2p5d paint <clean-pack> --sheet <edited-lit.png> > painted.json
  glb-to-2p5d paint <clean-pack> --cells <drawing.json> > painted.json
  glb-to-2p5d recipe <model.glb> > library-source.json
  glb-to-2p5d library <recipe.json> --out <new-directory> [--reuse <old-library>]
  glb-to-2p5d verify <library-directory>

  -o, --out        New pack, library, directed takes or offline probe directory
  --reuse          Copy verified unchanged bakes from a previous library
  -p, --plan       Optional JSON settings
      --checks     Measure plants, grip, marker distances, stance and weapon paths during probe
      --pins       Embed posed mesh geometry for offline surface picking in the probe page
      --score      Character layers for direct or a passage for rehearse
  --sprite-motion  Sprite Motion v3 project and eight animated PNGs
                   Requires a plan with a clip and at least two frames
  --keep-rig       Include the embedded source GLB for offline posing and rebaking
  --drive          Replace selected local rotations with fitted Armature curves
  --key            Exact zero-based key on an animation track (keys lists tracks)
  --tip-depth      Extra tip depth away from the camera. Default 0
  --approved-only  Deliver only approved library revisions, without editable files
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
      'keep-rig': { type: 'boolean' },
      drive: { type: 'string' },
      key: { type: 'string' },
      track: { type: 'string' },
      project: { type: 'string' },
      weapon: { type: 'string' },
      name: { type: 'string' },
      'tip-depth': { type: 'string' },
      'approved-only': { type: 'boolean' },
      runtime: { type: 'boolean' },
      row: { type: 'string' },
      at: { type: 'string' },
      view: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      cells: { type: 'string' },
      sheet: { type: 'string' },
      reuse: { type: 'string' },
      out: { type: 'string', short: 'o' },
      plan: { type: 'string', short: 'p' },
      checks: { type: 'string' },
      pins: { type: 'boolean' },
      score: { type: 'string' },
    },
  });
  const [mode, file] = positionals;
  const spriteMotion = values['sprite-motion'];
  const only = (...keys) => Object.keys(values).every((k) => keys.includes(k));
  if (values.help) console.log(help);
  else if (values.version) console.log(version);
  else if (positionals.length !== 2) throw Error('Expected a command and a GLB path');
  else if (mode === 'keys' && only()) {
    const rig = await openRig(file);
    console.log(JSON.stringify(rig.keys));
    rig.dispose();
  } else if (mode === 'review' && values.out && only('out'))
    console.log(JSON.stringify(await review(file, values.out)));
  else if (mode === 'deliver' && values.out && only('out', 'approved-only'))
    console.log(
      JSON.stringify(await deliver(file, values.out, { approvedOnly: values['approved-only'] })),
    );
  else if (mode === 'verify' && values.runtime && only('runtime'))
    console.log(JSON.stringify(await checkRuntime(file)));
  else if (
    mode === 'attach' &&
    values.out &&
    values.project &&
    only('out', 'project', 'weapon', 'name', 'tip-depth') &&
    (values['tip-depth'] === undefined || values['tip-depth'].trim())
  )
    console.log(
      JSON.stringify(
        await attach(file, await json(values.project), values.out, {
          weapon: values.weapon,
          name: values.name,
          tipDepth: values['tip-depth'] === undefined ? 0 : Number(values['tip-depth']),
        }),
      ),
    );
  else if (
    ['project', 'name', 'weapon', 'tip-depth', 'approved-only', 'runtime'].some((k) => k in values)
  )
    throw Error('Invalid options for ' + mode);
  else if (values['keep-rig'] && mode !== 'bake') throw Error('--keep-rig needs bake');
  else if (values.drive !== undefined && (!values.drive || !['rebake', 'pose'].includes(mode)))
    throw Error('--drive needs rebake or pose');
  else if (
    ['row', 'view', 'at', 'key', 'track'].some(
      (k) => values[k] !== undefined && (mode !== 'pose' || !values[k].trim()),
    )
  )
    throw Error('--row, --at, --key, --track and --view need pose and a value');
  else if (values.score !== undefined && (!['direct', 'rehearse'].includes(mode) || !values.score))
    throw Error('--score needs direct or rehearse and a JSON file');
  else if (values.checks !== undefined && (mode !== 'probe' || !values.checks))
    throw Error('--checks needs probe and a JSON file');
  else if (values.pins && (mode !== 'probe' || !values.out))
    throw Error('--pins needs probe and --out');
  else if (
    values.cells !== undefined &&
    (mode !== 'paint' || !values.cells || values.sheet !== undefined)
  )
    throw Error('Choose paint with either --cells or --sheet');
  else if (values.sheet !== undefined && mode !== 'paint') throw Error('--sheet needs paint');
  else if (mode === 'library' && values.out && !values.plan && !spriteMotion && values.reuse !== '')
    console.log(JSON.stringify(await library(file, values.out, values.reuse)));
  else if (values.reuse !== undefined)
    throw Error('--reuse needs library and a previous directory');
  else if (mode === 'pose' && values.out && values.plan === undefined && !spriteMotion) {
    console.log(
      JSON.stringify(
        await poseProject(file, values.out, {
          row: values.row === undefined ? undefined : Number(values.row),
          key: values.key === undefined ? undefined : Number(values.key),
          track: values.track === undefined ? undefined : Number(values.track),
          at: values.at === undefined ? undefined : Number(values.at),
          view: values.view,
          drive: values.drive ? await json(values.drive) : undefined,
        }),
      ),
    );
  } else if (mode === 'rebake' && values.out && values.plan === undefined) {
    const m = await rebake(file, values.out, {
      spriteMotion,
      drive: values.drive ? await json(values.drive) : undefined,
    });
    console.log(JSON.stringify({ out: values.out, frames: m.rows, rig: m.rig }));
  } else if (
    mode === 'paint' &&
    (values.sheet || values.cells) &&
    !values.plan &&
    !values.out &&
    !spriteMotion
  )
    console.log(
      JSON.stringify(
        await paintPlan(file, values.sheet, values.cells ? await json(values.cells) : undefined),
        null,
        2,
      ),
    );
  else if (
    mode === 'direct' &&
    values.score &&
    values.out &&
    values.plan === undefined &&
    !spriteMotion
  )
    console.log(JSON.stringify(await direct(file, await json(values.score), values.out), null, 2));
  else if (
    mode === 'rehearse' &&
    values.score &&
    values.out &&
    values.plan === undefined &&
    !spriteMotion
  ) {
    const result = await rehearse(file, await json(values.score), values.out);
    console.log(
      JSON.stringify(
        { output: result.output, drawings: result.drawings, clips: result.clips },
        null,
        2,
      ),
    );
  } else if (mode === 'recipe' && !values.out && !values.plan && !spriteMotion)
    console.log(JSON.stringify(await starter(file), null, 2));
  else if (mode === 'verify' && !values.out && !values.plan && !spriteMotion)
    console.log(JSON.stringify(await verify(file)));
  else if (mode === 'inspect' && !values.out && !values.plan && !spriteMotion) {
    const { info, meshes, scene } = await loadModel(file);
    const nodes = [];
    scene.traverse((node) => {
      const name = node.userData.name ?? node.name;
      if (name) nodes.push(name);
    });
    const parts = meshes.map((mesh, part) => ({
      part,
      name: mesh.userData.name ?? mesh.name,
      vertices: mesh.geometry.attributes.position.count,
    }));
    console.log(JSON.stringify({ ...info, nodes, parts }, null, 2));
  } else if (mode === 'probe' && values.plan && values.out !== '' && !spriteMotion)
    console.log(
      JSON.stringify(
        await probe(file, await json(values.plan), values.out, {
          checks: values.checks ? await json(values.checks) : undefined,
          pins: values.pins,
        }),
        null,
        2,
      ),
    );
  else if (mode === 'bake' && values.out) {
    const options = values.plan ? await json(values.plan) : {};
    const m = await bake(file, values.out, options, { spriteMotion, keepRig: values['keep-rig'] });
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
  const message =
    e instanceof SyntaxError ? 'Invalid JSON in model, plan, checks or library' : e.message;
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
