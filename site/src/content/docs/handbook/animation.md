---
title: Animation and sockets
description: Choose loop timing and find projected attachment points in the manifest.
sidebar:
  order: 3
---

## Sample the clip

Use `inspect` to find the exact clip name or its zero-based index. A loop samples the half-open interval from zero to the duration. A one-shot with two or more frames includes both endpoints. A single frame uses time zero.

The case plan samples one second eight times. The last sample is at 0.875 seconds. At 1 second playback returns to row zero, so there is no duplicate hold at the join.

```json
{
  "pivot": [48, 71],
  "clip": "Unlatch",
  "frames": 8,
  "loop": true,
  "sockets": [
    { "name": "handle", "node": "lid", "offset": [0, 0.21, 0.36] }
  ]
}
```

The renderer preserves root motion. A drifting walk may already move forward in the GLB. Check the loop in the source before applying a second movement in your game.

## Follow the handle

A socket identifies one node or bone by name. Its optional offset uses that node's local coordinates, so it rotates with the lid. Each entry in `manifest.sockets` corresponds to one tile. A plan without sockets produces an empty array.

Run this example from the directory containing `my-pack` using Node.js.

```js
const pack = require('./my-pack/manifest.json')
const row = 4
const view = pack.columns.indexOf('front_left')
const [x, y, metres] = pack.sockets[row * 8 + view].handle
console.log({ x, y, metres })
```

X and Y are fractional coordinates inside the tile. Multiply the column and row by `tileSize` and add those offsets to locate the point in the full sheet. Positive depth points toward the camera. Socket coordinates alone cannot tell you whether another part of the model hides the handle.

## Compare an entire movement

[Watch two continuous takes](/glb-to-2p5d/rehearsal/). Both start on the same hinge. Watch how long the lid stays open, when it settles and what happens on the second lift. A brief handle movement is easier to judge when you can see the lead-in and recovery.

To reproduce the study, unpack the [sample](/glb-to-2p5d/case.tar.gz) and run the command in its `example` directory.

```sh
glb-to-2p5d rehearse case.glb --score passage.json --out comparison
```

Open `comparison/index.html`. The plan uses 30 samples per second and two viewing angles. Check `passage.json` to see the named poses and timing of each take. Change one wait, choose a new output directory and compare the result.
