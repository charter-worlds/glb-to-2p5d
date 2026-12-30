# From a GLB to a sprite

Use a trusted, self-contained GLB 2.0 master. Start with `npm ci` in a checkout. For the GitHub release, install the attached tarball with `npm install --global ./glb-to-2p5d-1.0.3.tgz` and use `glb-to-2p5d` in place of `node src/cli.js`.

```sh
node src/cli.js inspect porter.glb
node src/cli.js bake porter.glb --out porter-idle --plan porter.json
```

Inspect reports rest bounds, named clips and their zero-based indices, input hash, images and skinned primitives. Choose one immutable origin near the feet in source coordinates. Check that scale corresponds to actual body height. Use the same pixels per metre for related actors.

## A plan

This example assumes the scene contains a clip named Idle and a single node named Hand.R. Leave out sockets or the clip if they are absent. All plan fields are optional.

```json
{
  "size": 96,
  "pivot": [48, 84],
  "origin": [0, 0, 0],
  "scale": 1,
  "front": 0,
  "cameraYaw": 45,
  "elevation": 35,
  "samples": 3,
  "edge": "coverage",
  "clip": "Idle",
  "loop": true,
  "frames": 8,
  "sockets": [{"name": "grip", "node": "Hand.R", "offset": [0, 0.02, 0]}]
}
```

- Axes are glTF +Y up, +Z forward. The camera looks down from the horizon by the elevation in degrees. Front is the source heading measured from +Z toward +X. The eight columns always start facing the camera, followed by turns toward screen left. Camera yaw locates those columns in a world. A 35° elevation gives a 1.743:1 floor diamond at 45° yaw. Use 30° for a 2:1 diamond.
- Scale is metres per source unit. The default pixelsPerMeter is 64 divided by (1.75 × cos 35°), also for props. Set it explicitly for a different scale. Tile sizes range from 16 to 512 pixels. Pivot uses integer pixel edges from the tile's upper left. It defaults to half width and seven eighths height, rounded to the nearest integer with ties rounded up. For size 101 this gives [51, 88]. Increase size for a crest or move the pivot up for a deep prop. Out-of-bounds vertices and empty views fail the entire bake.
- Sample counts 1–4 specify the number of samples per axis. Coverage keeps fractional edge alpha. Cutout uses a half-coverage threshold. Use `"edge": "cutout"` for a hard edge. Transparent pixels have zero RGB. Use nearest filtering without mipmaps at native scale.
- Set clip by exact name or numeric index. Without an explicit pose list, sampling is uniform. A single sample uses time zero. A loop uses i × duration / frames. One-shots include both endpoints when there are multiple frames. Select 1–64 frames, up to 8 megapixels total. The converter preserves source root motion. Verify stance and loop seams visually.
- A socket samples a node or bone and a node-local offset. Its output is fractional tile X, tile Y, and signed metres toward camera. Entries and silhouette bounds are row-major. Socket positions alone do not determine whether an object is hidden behind the body.

## Choose the drawings and the holds

The following plan uses a hypothetical clip at least 0.4 seconds long. Replace the name and key times with values from your master.

```json
{
  "clip": "Lift",
  "poses": [
    { "at": 0, "holdMs": 110 },
    { "at": 0.12, "holdMs": 40 },
    { "at": 0.18, "holdMs": 85 },
    { "at": 0.4, "holdMs": 140 }
  ],
  "lighting": { "direction": [-0.6, 0.62, 0.71], "fill": 0.5, "key": 0.9, "ev": 0.25 }
}
```

Each row selects a source time in seconds and a screen duration in whole milliseconds (1–65535). Choose 2–64 rows. The baker infers the frame count. If supplied, `frames` must agree. Repeating or reversing keys is valid. The example plays for 375 ms including the final hold. For a loop, the last hold runs out before it wraps. Choose your own seam.

Use `animation.times` for playback starts in seconds, and `animation.duration` for total playback time. Optional `animation.sourceTimes` records which clip pose drove each row, including all layers and sockets. Do not divide the duration by the frame count for authored holds. Use a clock driven by the simulation for gameplay events.

The light direction is normalized in camera coordinates (right, up, toward viewer). Fill ranges from 0 to 2, key intensity from 0 to 4, and exposure from −5 to +5 stops. The defaults preserve the original bake. Exposure affects only the lit result. A doubled exposure adds one stop. Check bright areas for clipping.

Set `"normalMaps": true` to use tangent-space normal maps in the normal and lit sheets. Export a valid four-component TANGENT attribute with the correct UV set on each normal-mapped primitive. The renderer uses the supplied basis, skinning, scale and handedness. Re-export tangents or leave this option off if they are missing. Evaluate detail at native size.

## Check a performance before drawing

For a first run with no external assets, use `npm run demo` and open the printed `probe/index.html` path. The moving case lid makes it easy to check which pixels change and which stay fixed.

Start with the unpainted master. Run `inspect` to see the number of skinned primitives, distinct joints, available morph targets and clips. A static mesh can still have shape controls. The baker consumes the existing rig and animation. It cannot build a skeleton, recover missing features or decide if an action reads well.

```sh
node src/cli.js inspect porter.glb
node src/cli.js probe porter.glb --plan blink.json --out blink-review
node src/cli.js bake porter.glb --plan blink.json --out blink-pack --sprite-motion
```

Open `blink-review/index.html` locally. Pick **1× native** to judge the delivered size. Use **Find peak** or click a pixel to magnify the same point in all three panels. Amber marks a change in coverage, including pixels whose color also changed. Teal marks a change in RGB alone. The display highlights even a single byte of difference. The panel starts on the row with the greatest vertex travel. Play starts from the beginning.

For a model with an Idle clip at least half a second long and two named eyelid targets on Head, save the following as `blink.json`. Substitute exact names from `inspect`. Here the pose stays at the same source time for all three rows. Only the middle drawing closes the eyes.

```json
{
  "clip": "Idle",
  "poses": [
    { "at": 0.5, "holdMs": 400 },
    {
      "at": 0.5,
      "holdMs": 100,
      "morphs": [
        { "mesh": "Head", "target": "BlinkLeft", "weight": 1 },
        { "mesh": "Head", "target": "BlinkRight", "weight": 1 }
      ]
    },
    { "at": 0.5, "holdMs": 400 }
  ]
}
```

The clip supplies the starting weights, including signed corrections. Plan-level `morphs` then set specific channels for the take. A row's `morphs` take precedence on that row only. Each list allows up to 128 distinct mesh and target pairs with absolute weights in [0, 1]. An omitted pair keeps its underlying value. Use the logical mesh name, even when a face spans multiple materials. The same controls apply to each material section of that instance. Other instances keep their own weights. For details see the [glTF morph target rules](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#morph-targets).

Under `clips[].morphTracks`, `varying` lists channels that can change across the clip. A cubic curve can move between identical keys. The `minKey` and `maxKey` fields cover stored values only. They exclude tangents and potential overshoot. A clip with zero head weights can still move the head through its joints.

### Read the measurements

With a clip alone, the probe compares each sample against the model's rest state. If any row or the plan supplies morph controls, every row is compared with its own source time before overrides. This isolates the control while the actor moves. Probing a static shape also works. Use a clean plan without paint. Both sides must fit the camera.

The command prints JSON. Adding `--out` saves the same `probe.json`, three eight-direction PNGs and the offline viewer in a new directory. It produces a diagnostic report, separate from the game pack.

| Field | Meaning |
| --- | --- |
| `movedVertices`, `maxMetres` | Count of changed vertex positions and greatest world displacement after applying plan scale. Seam duplicates and hidden vertices count. |
| `views[name].maxPixels` | Largest projected vertex displacement before sampling, including hidden surfaces. |
| `changedPixels`, `coverageChanges` | Native lit pixels with any RGBA change, and the subset whose alpha changed. |
| `peakByteDelta`, `peakAt` | Largest absolute channel difference from 0 to 255 and the first tile-local [x, y] attaining it, or null for identical tiles. |

Test the same pose at one other camera angle or resolution. Vary one setting at a time. A moving vertex can lie behind another surface or travel less than a sample. A changed pixel alone cannot establish whether the player noticed a glance.

### Isolate a clear shell

A [transmissive material](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_transmission/README.md) can use opaque coverage. The ordinary CPU pass draws it as opaque, which may hide the iris behind a cornea. Inspect `transmission` for material indices and affected node and primitive indices. On a separate comparison take, add `"omitTransmission": [4]` only if material 4 is the intended shell and `canOmit` is true. This requires a transmission factor of 1, no transmission texture, zero metallic factor and opaque coverage.

All parts using that material are omitted from color and depth in both panels. Opaque eyelids still occlude the eye. Compare with an unaltered take and check both open and closed eyes. Omission loses tint, reflections, attenuation and refraction. It is a visibility test. Use the original engine render to review those optical effects.

### Follow a point on a moving surface

Run `npm run demo` to try this on the moving case lid. For your own master, use the clean bake plan containing the clip and its sampled drawings.

```sh
node src/cli.js probe porter.glb --plan walk.json --out walk-study --pins
node src/cli.js probe porter.glb --plan walk.json --checks surface-check.json --out walk-replay
```

1. Open the first study’s `index.html` locally. Choose a view that exposes the part. Click to magnify, then enable **Pin a surface** and click in the middle panel.
2. For a step, pick a point near the sole. Set the first and last drawings of the plant. Check the whole interval with **Max drift**. A heel and the ball of a foot can have different contact windows. Start a new check for the next contact.
3. For a grip, choose **Measure to another point**. Change the angle or frame if needed, then click the prop. Scrub the clip. The two dots remain attached to the same triangles, even when hidden. Distance between two chosen points cannot establish whether solid surfaces touch or intersect.
4. **Save check** downloads a JSON recipe for that selection. Use the second command with the saved file. **Magnify track** centers the main marker. **Link to frame** opens the saved track, angle, frame, zoom and crop. An unsaved selection lives only in that page.

**Keep pin-enabled pages private.** The optional `--pins` flag embeds the triangle indices and posed vertex positions of the included meshes in the offline HTML. It requires `--out` and a browser with `DecompressionStream`. Positions plus indices are limited to 64 MiB before compression, in addition to the pixel hit maps. Leave out `--pins` for a smaller replay with the selected tracks and no embedded pose mesh. The probe sheets stay clean either way.

Picking follows the depth and alpha-test winner of the covered subsample nearest the pixel center. Ties use raster order. The recipe records the original part, triangle and three barycentric weights. The viewer uses float32 positions and two 16-bit weights. A replay evaluates the saved weights against the freshly sampled geometry. Expect small rounding differences. A pin on a boot edge is rarely the lowest point on the sole.

### Write repeatable checks

`--checks` also works without `--out` for a JSON report. Supply one to 64 uniquely named tracks. `first` and `last` are inclusive drawing numbers starting at 1. They default to the whole take. Use at least two drawings per window. Windows never wrap from the last drawing to the first. Use separate tracks across a release or regrip.

The example assumes a plan with seven or more drawings and named sockets for the sole, pelvis, boots, hand, prop and blade tip. `inspect` lists node names and mesh parts. Socket names come from the plan.

```json
{
  "tracks": [
    {"kind":"plant", "name":"Left plant", "point":"sole", "first":2, "last":6, "floorY":0},
    {"kind":"grip", "name":"Tool grip", "hand":"palm", "handle":"hilt"},
    {"kind":"gap", "name":"Fingers to hilt", "a":"finger", "b":"hilt"},
    {"kind":"shift", "name":"Stance", "point":"hips", "left":"boot_l", "right":"boot_r"},
    {"kind":"span", "name":"Blade", "base":"hilt", "tip":"tip"}
  ]
}
```

| Track | What to read |
| --- | --- |
| `plant` | Horizontal drift from the first sample, cumulative horizontal path and signed height above `floorY` (default zero). A return to the start can hide a slide if you look only at the final drift. |
| `grip` | Socket separation, offset drift in hand coordinates and relative rotation from the initial grip in degrees. `linked` warns when one node is the other or its ancestor. A shared parent or an imposed constraint may also mask a problem. |
| `gap` | Unsigned 3D separation, signed change from the first sample, and each view’s projected distance. Try an upper and lower lid at two sprite sizes. |
| `shift` | Projection of a marker onto the horizontal line from left (0) to right (1), width and distance off that line. Coincident supports give null. This measures position only. Judge loading, anticipation and recovery in motion. |
| `span` | 3D length, projected length per view, tip travel between drawings as a chord and an estimated path through eight equal source-time subdivisions. The first drawing has no incoming segment. The overlay follows clip time between selected poses, including reversed samples. A skipped interval or a stepped key can appear as a connecting line. |

World distances are metres after plan scale in the Y-up scene. Camera origin and pivot affect screen positions only. For `plant`, choose either a named `surface` socket for a rigid moving deck or `travel` for external constant XYZ velocity in metres per **playback** second. Travel adds displacement from the window start. Use measured controller velocity for an in-place cycle. Adding it to a moving root can double-count travel. Surface height uses the deck’s local up axis. Grip and surface axes must be right-handed and free of shear.

Use node sockets for `grip`, `span` and the moving deck. Other markers can also come from saved `pins` or `vertices`, such as `[{"name":"sole","part":0,"index":123}]`. Supply the exact `source` SHA-256 from `inspect` whenever either array is present and nonempty. Part, vertex and triangle indices start at zero. Part numbers remain stable when a shell is omitted. Omitted parts cannot be selected. The combined limit is 64 pins and vertices.

`checks.frames` stores marker positions and fractional projections in `checks.directions` order. `checks.tracks[].samples` covers only the requested window. Except for the tip path estimate, checks sample the selected drawings. They can miss events between drawings. Projections include occluded points. Inspect the actual lit pixels before accepting a take.

## Direct several performances on one rig

In a source checkout run `npm run demo`. Open the printed `takes/review/index.html` and compare the two ways of lifting a case lid. One pauses before opening just far enough to peek inside. Both reach the viewing pose at 200 ms and close at 460 ms. The example uses [a small score](../examples/case-score.json). The demo supplies the generated GLB's hash and saves the runnable score in `takes/score.json`.

For a rig of your own, start with a trusted embedded GLB, unique named nodes with translation, rotation and scale (TRS), and continuous source clips. Copy `sha256` from `inspect` into the score. Use a fresh directory for each pass.

```sh
node src/cli.js inspect actor.glb
node src/cli.js direct actor.glb --score score.json --out rehearsal
node src/cli.js verify rehearsal/review
```

Write down what you expect to see before setting angles. For example, a man who spent years steadying parcels on narrow stairs might tuck his spare arm against his ribs on both turns and recoveries. Start with an unedited take on the same body and keep the same camera. Check whether the habit survives a change of task.

- Each `action` in `actions` selects a clip by index or unique name. Give it 2–64 named `beats` with increasing `at` times (source seconds) and `holdMs` (sprite playback milliseconds). Use portable lowercase IDs for actions and actors. The product of the two counts may be at most 64 takes.
- Each actor has an `id`, a `reference` pointing to a character brief or rehearsal, an observable `intent`, and a list of `layers`. Use an empty list for the control. Each layer rotates a named node in local XYZ degrees, after the source rotation and any preceding layers. Smooth interpolation joins the keyed offsets. Outside that span the first or last offset remains in effect. Add explicit zero keys where the performer must return to the original pose.
- Omit a layer's `action` to apply it to every action, or give one ID or a list. Each selected action must have the named beats. An actor's optional `holds` overrides drawing lengths by beat name across actions. Mark a beat `"sync": true` to reject any take that changes its onset on the sprite clock. The GLB retains source time. The report lists each locked onset.
- Put foot or other node names in top-level `protect` to prohibit edits to those nodes and their ancestors. This preserves their source motion, including any existing sliding. For an independent foot or blade check, use `probe` on the exported GLB.

Example actor for two cuts that both use `guard`, `meet` and `rest` beats. The angles depend on the joint's local axes.

```json
{
  "id": "tucked",
  "reference": "Stairwell rehearsal, take 4",
  "intent": "Keep the free arm close during the turn and ease it down on recovery.",
  "layers": [
    {
      "action": ["forehand", "backhand"],
      "node": "Elbow.L",
      "keys": { "guard": [-12, 0, 0], "meet": [-28, 0, 0], "rest": [0, 0, 0] }
    }
  ]
}
```

### Fit a rigid prop

Use a separate prop node outside the hand hierarchy in the same GLB. Identify a point and orientation in each local frame, such as the middle of the handle and the point inside a closed hand. Defaults are zero offset and zero XYZ rotation. The solver aligns those two frames under their respective parents. Grip frames require positive uniform world scale. A weapon baked into the character skin needs a separate rigid copy first.

Example top-level score fields, with illustrative offsets in local model units and limits in millimetres and degrees.

```json
{
  "protect": ["Boot.L", "Boot.R"],
  "rate": 60,
  "prop": {
    "node": "Sabre",
    "hand": "Hand.R",
    "palm": { "offset": [0, 0, 0], "degrees": [0, 0, 0] },
    "handle": { "offset": [0, 0.037, 0] },
    "maxGapMm": 1.5,
    "maxAngleDeg": 0.15,
    "refine": 5,
    "mounted": true
  }
}
```

The tool retains source key times and beats, adds a regular grid (`rate` from 1 to 240 Hz, default 120), and writes linear tracks for the affected channels. It rejects STEP clips. After reopening the GLB it measures every grid key and midpoint. With limits and `refine` (0–6 rounds, default 0), failed intervals get extra keys. An unresolved violation fails the export. These sampled checks cannot certify continuous contact, finger placement, joint comfort or blade clearance. Inspect the actual grip and path. Split long takes before hitting 10,000 sample times per take or 100,000 per batch.

For a prop that stays in one hand for the entire clip, `"mounted": true` also produces **mounted.glb**. Use that copy for real-time playback in engines that resample imported curves. A second, separately interpolated track can let a fast-moving hilt drift away from the wrist. This copy parents the rigid mesh to the hand with a single local transform. It requires one scene, constant scales on both chains and an animated character. It cannot switch hands, drop or throw the prop.

The unparented **performances.glb** still has to pass the independent grip check first. The report and sprite sheets use that file. A perfect attachment in the mounted copy tells you nothing about whether the original grip was well chosen. Check a profile view and a view along the handle, including the clearance between knuckles and guard.

### Review the result

`performances.glb` contains the selected takes as named clips. The original stays untouched. `score.json` retains the brief, `report.json` records hashes, timing, grip measurements and identical lit sheets, and `motions.json` can rebuild the review with the library command. The review recipe sets `exactRotations` to read normalized, stored quaternion keys at exact drawing times. Interpolated subframes still use the ordinary player.

Use a shared `plan` for camera, sockets and lighting. The score controls clips, poses, frame counts and exact rotations. Takes are unpainted one-shots. Set top-level `spriteMotion` to true for Sprite Motion exports. To create a local blind comparison, include a `match` block like this one in a score with two actors and at least two actions.

```json
{
  "match": {
    "actors": ["tucked", "open"],
    "actions": ["forehand", "backhand", "interrupted"],
    "window": [3, 12]
  }
}
```

Open `match.html`. Two performers demonstrate the first action. Match a different action to one of them, or choose **Can't tell**. The optional window selects an inclusive range of one-based drawing numbers shared by all selected actions. Use it to hide identical starts and finishes. Test silhouettes, equal holds and the actual sprite size. Shuffle discards the answer. Identity is hidden during playback only. The files contain the notes, IDs and the original GLB data, so keep private material local.

## Watch a continuous performance

Use `rehearse` when a single move ends too soon to judge the approach, interruption and recovery. Each take is a new continuous GLB clip. The local viewer plays two takes at the same instant, optionally loops them, and can change views without losing your position. No game engine is required.

Run `npm run demo` for a working [two-take example](../examples/case-passage.json). For a held weapon, start with the mounted copy from `direct`. Set the new score's `source` to **that file's** SHA-256.

```sh
node src/cli.js inspect rehearsal/mounted.glb
node src/cli.js rehearse rehearsal/mounted.glb --score passage.json --out study
```

Open `study/index.html`. Keep the numbered strips next to it. The viewer reconstructs each drawing at its original pivot, even across strip boundaries. Use Space to play or pause, arrow keys to step, or a chapter label to pause at that time. The optional trail traces the first socket in your plan. Native size displays one sprite pixel per CSS pixel.

### Author a passage

1. Choose a shared `durationMs` (100–60,000). Put named poses in `poses`. Each samples a source `clip` at `at` seconds. Use clips with rotation and translation channels, and unique named TRS nodes. A pose samples the rig at that instant. Add enough intermediate poses to describe the actual path, particularly through a turn.
2. For each take give a portable `person` and `style` ID, an optional `note`, and ordered `keys` covering 0 to `durationMs`. Each key needs integer `ms` and a named `pose`. Both pose and key can include a `turn` map of local XYZ degree offsets. A key can also override the local XYZ `position` of the shared `root` node. Between keys the tool interpolates translations and sign-aligned, normalized quaternions on a cubic curve. Use `stop: true` to settle at a key. Repeat an identical pose at two instants for a hold.
3. A `loop` of true checks that every animated channel ends in its starting transform and enables looping in the viewer. Without it, the viewer stops at the end by default. Optional `chapters` use ordered `ms` and `label`, beginning at zero.
4. Set `rate` for GLB sampling (24–240 Hz, default 120), plus exact key and foot-contact times. Set `fps` for drawings (1–60, default 30). List the desired `views` from the eight direction names. Use one shared `plan` for framing. Long reviews store lit PNG strips and a GLB. For relighting layers or Sprite Motion, bake a chosen segment from `rehearsal.glb` with the ordinary pose plan.

The score supports up to 16 distinct person/style pairs, 512 named poses, 2,048 keys per take and 32,000 drawings per review. Reduce the number of views for a quick rehearsal. The report records file hashes and measurements. The score and the viewer include names and notes. Treat private work as local material.

### Keep feet on the floor

Optional `legs` in a take define independent two-bone chains. This example uses a rig with metre units, +Y up and +Z forward. The foot joint sits 13 cm above the deck. Adapt all points to the actual rig.

```json
{
  "legs": [{
    "upper": "Thigh.L", "lower": "Shin.L", "foot": "Ankle.L",
    "pole": [0.15, 0, 1],
    "at": [0.14, 0.13, 0.02],
    "turn": 8,
    "steps": [
      { "from": 350, "to": 740, "at": [0.16, 0.13, 0.21], "lift": 0.06, "turn": 12, "roll": 3 }
    ],
    "sole": {
      "y": 0, "toleranceMm": 1,
      "points": [[0, -0.13, -0.08], [0, -0.13, 0.16]]
    }
  }]
}
```

The solver uses a world-space knee direction (`pole`), fixed joint lengths and direct parent links. It owns all three joint rotations. Supply absolute world-space foot targets in `at`. Each step moves the foot between `from` and `to` milliseconds. Lift is in metres. Turn applies yaw in degrees relative to the bind orientation. Optional roll gives the foot opposite local X pitches on departure and approach. The tool rejects unreachable targets.

The exporter reopens the GLB and measures planted position and orientation at keys and midpoints. Optional `sole` points sit in the foot joint's local space. The lowest point must stay above the floor within tolerance throughout the step and touch it while planted. These samples cover only the specified points. Inspect deformed skin, heel lift, balance and blade clearance separately.

### Distinguish the person from the style

Supply all four combinations of two people and two styles to unlock matched comparisons. For example, watch the same person perform both versions, then watch both people perform the same version. In **Blind comparison**, study A and B on one passage, switch styles and identify A as X or Y. **Can't tell** is a useful answer. No score is collected. Identity is hidden in the display only.

## Finish a drawing in a pixel editor

Bake into a new folder first. Preserve that clean pack. Open a copy of its `lit.png`, lock alpha, and draw on a separate layer. Export the flattened result at the same size in 8-bit sRGB PNG with transparency intact. Keep layer names and work files in the editor's native project.

```sh
node src/cli.js bake porter.glb --plan lift.json --out clean
node src/cli.js paint clean --sheet edited-lit.png > finished-plan.json
node src/cli.js bake porter.glb --plan finished-plan.json --out finished --sprite-motion
```

The second command prints a complete plan. Redirect only to a fresh file. The last option is for animated takes. To revise, compare the full edited sheet to the **original clean pack** again. Remove `paint` to return to the clean render. For a library, copy just the `paint` object onto the matching motion.

For the PNG workflow, up to 65,536 changed pixels are stored as sheet X, sheet Y and six hex digits for RGB. Transparent RGB is ignored. A changed silhouette, missing alpha, wrong dimensions or empty edit fails. Edits apply only to lit imagery including the review, turnaround, animated PNGs and v3 project. Albedo, depth, alpha, normals, masks and sockets stay intact. Edit the master for geometry or relighting changes.

The plan binds the edits to the source hash, sampled pose times, framing and clean RGBA bytes. A changed hold on the same drawing is safe. If a new master or projection invalidates the edits, inspect the new clean sheet and transfer only the corrections that still belong. Never replace the signature manually.

### Draw small features directly on a tile

A face or a shoulder patch may need just a few intentional marks. Use a keyed drawing to store those marks as editable rows in a palette. The drawing is specific to the facing and pose you select. Always inspect the result alongside neighbouring frames. The renderer does not infer facial landmarks or track movement.

```json
{
  "lit": "replace with the clean manifest's files[lit.png] digest",
  "palette": { "s": "523b38", "h": "d79d72" },
  "cells": [
    { "view": "front_right", "frame": 1, "x": 46, "y": 30, "rows": ["ss.h", ".hs."] }
  ]
}
```

Choose your own colors and replace the example location with covered pixels. The `lit` value is the SHA-256 of the clean PNG. Select the view by its name in the manifest. Frames start at 1. X and Y start at 0 in the upper left of each tile. Row strings progress downwards. Each ASCII letter or digit names a palette entry. A period leaves the pixel alone. Missing colors, marks on transparent pixels, overlaps and out-of-tile rows fail. The budget is 8,388,608 row characters including periods. The palette and rows stay editable in the plan.

```sh
node src/cli.js paint clean --cells drawing.json > finished-plan.json
node src/cli.js bake porter.glb --plan finished-plan.json --out finished
```

For a density comparison keep the same camera and physical scale. Multiply tile size, pivot coordinates and pixels per metre together. For example a 96 px tile and pivot [48, 84] become 288 px and [144, 252] at three times the density. Render new drawings for the larger grid. Compare both at the same on-screen height using nearest sampling. The denser result requires nine times the sheet pixels and may exceed the sheet limit for longer clips.

## Read a pack

The manifest records SHA-256 hashes, camera, sample times, warnings, projected metadata and a shared depth range across all rows and columns. Every sheet has eight columns and a common straight alpha. The review sheet enlarges the first pose. The separate turnaround strip for animated packs contains only that pose.

| PNG | Interpretation |
| --- | --- |
| albedo | sRGB base color, texture and vertex color |
| normal | Linear camera-space surface normal, decoded as 2 × RGB − 1, right, up, toward viewer |
| mask | Linear R occlusion, G roughness and B clamped peak emission. Missing occlusion defaults to 1 |
| depth | Linear grayscale, white nearer. Interpolate from depth.min to depth.max. One visible surface per sample |
| lit | sRGB warm inspection light, separate from unlit channels |

This is a CPU triangle renderer with supersampled nearest texture reads. It accepts opaque or masked geometry with embedded PNG, JPEG or static WebP via EXT_texture_webp. The WebP source takes precedence over a supplied core fallback. For pose work, keep the original node and clip names in the GLB. External files, BLEND, Draco, meshopt, Basis and instancing are unsupported. Materials are reduced to core channels. The default output uses geometric normals. The renderer omits metalness, colored emission and cast shadows. It does not simulate a full PBR renderer. Keep rights and license records with the source asset.

## Keep a rig with a sprite

For an editable local pack, add `--keep-rig`. This copies the complete input GLB into the output, including embedded textures, skins, weights, inverse bind matrices, morphs and all clips. **Anyone with this pack receives the model.** Keep these packs out of public builds unless you intend to distribute the source. Bake the clean actor first. A pixel correction belongs to a particular drawing and needs review after the pose changes.

```sh
node src/cli.js bake actor.glb --plan swing.json --keep-rig --out original
node src/cli.js pose original --row 0 --view front_right --out first
node src/cli.js pose original --at 0.425 --view left --out passing
node src/cli.js rebake original --drive timing.json --out revised
node src/cli.js rebake revised --out replay
```

The pack owns `rig.glb` and `rig.json`. Move the entire directory. The loader checks the GLB and metadata hashes before use. Both the original and revised pack keep the unmodified input model. The revised pack also stores its rotation curves in `rig.json`. Reopening it applies those curves to the original once. An ordinary GLB player sees only the source animation. Replacing a drive starts from the original clip.

`pose` writes the rendered PNG, a Sprite Motion v3 placement project, and two JSON files. `pose.json` contains each node's world matrix in column-major order, its projected pixel position and depth toward the camera, plus attachment positions. `skeleton.json` converts this into Sprite Motion's camera-relative coordinates, including the projection basis. The editor's X is screen right, Y is away from the camera, Z is screen up. Each glTF node provides a head. The first child supplies the display tail, or the head doubles as the tail for a leaf. Nonzero socket offsets produce extra endpoint markers. Use the matrices for transforms. A projected bone line cannot encode twist.

Use a zero-based `--row` for exact sheet registration including per-row morphs. Use `--at` for an arbitrary time in source seconds, including poses between sheet rows. This uses global morph settings. The editor receives a still with its matching skeleton. Its APNG playback has no live deformation tracks. Continue editing animation in the rig pack.

### Fit and replay Armature motion

In a Python environment with NumPy and Armature's `armature_core.procedural` installed, run `python examples/armature-fit.py original settings.json timing.json`. For example, with a one-second clip and both hands on one prop, this settings file moves both arm chains together and gives the chest a smaller timing change.

```json
{
  "branches": { "clavicle_r": 1, "clavicle_l": 1 },
  "nodes": { "chest": 0.35 },
  "warp": [[0, 0], [0.35, 0.30], [0.50, 0.67], [1, 1]],
  "toleranceDeg": 0.003
}
```

Each pair maps output seconds to source seconds. Both values must increase from zero through the complete clip. A branch selects its descendants too. Use disjoint selections, unique names and weights from 0 (original clock) to 1 (mapped clock). Only local rotations change. Check hand contact through the transition, particularly for props that also have animated translations.

The example fitter takes full-length, densely stored LINEAR quaternion channels. It exports the adaptive Hermite rotation subset as `glb-to-2p5d/drive-1`, bound to the exact GLB hash, clip index and node indices. Playback evaluates tangent-space cubics, maps them back to unit quaternions, updates the hierarchy, skins the mesh and projects it. Python is only needed for fitting. This adapter does not read native cyclic motion banks, fit translations or run a contact solver.

For repeated samples in Node, keep one rig open. Disable drawing to retrieve transforms and sockets alone.

```js
import { openRig } from './src/repose.js';
const rig = await openRig('revised');
try {
  const { pose, tile, skeleton } = rig.sample({ at: 0.425, view: 'front_right' });
  console.log(pose.sockets, tile.bounds, skeleton.bones.length);
} finally {
  rig.dispose();
}
```

## From one pose to a moving prop

An attachment is easiest to place when you can see the hand. A game needs to know where that attachment goes when the hand turns away. Pick one readable drawing, place a prop, then let the original joint carry the grip and tip across the animation.

### Inspect the handle

Unpack the [example](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz) and open a terminal inside its `example` folder. The case has a hinged lid with a named handle. This exercise works offline. Choose new output names if you repeat it.

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d keys editable
glb-to-2p5d pose editable --key 1 --view front_right --out open-lid
```

In `preview/index.html`, step to row 4. Select **handle** and **2× around attachment**. Switch between front and side. The trace follows the attachment across all eight drawings in playback order. The depth readout increases toward the camera. **Save Sprite Motion pose** downloads the current drawing with its projected skeleton. The review file contains the drawings and joint data. Keep it with the working files.

### Choose a time

| Selector | Use it when | What it samples |
| --- | --- | --- |
| `--row 4` | Matching a sprite sheet cell | Drawing 4, including its morph overrides |
| `--key 1` | Reopening an authored key | The actual time stored by the animation |
| `--key 1 --track 2` | Tracks have different clocks | Key 1 of track 2, applied to the whole rig |
| `--at 0.425` | Inspecting a pose between keys | Source seconds and global morph controls |

All indices here start at zero. The case has three keys at 0, 0.5 and 1 second. Its eight loop drawings put the middle key at row 4. Other clips can have distinct time arrays. Run `keys` for the available track indices and counts. Using the stored key avoids rounding a displayed timestamp. Two rows can sample the same second with different expressions.

### Place a prop in Sprite Motion

1. In the Sprite Motion v3 placement editor, choose **Load project**. Open the downloaded pose or `open-lid/sprite-motion.project.json`. Keep the actor image and skeleton in place.
2. Add a PNG prop from your own library. Double-click it to place it. Choose the original bone called `lid` in the case example, or a named wrist or weapon node on a character. Set the grip and tip anchors, offset, scale and rotation. Work in the flat editor view since the drawing already includes the camera angle.
3. Choose **Save project** and save the result as `placed.json`. This preserves the pose binding. The shorter placement export omits the binding.
4. Import the prop, then inspect the new pair of sockets.

```sh
glb-to-2p5d attach editable --project placed.json --name tool --out equipped
glb-to-2p5d review equipped --out inspect-tool
```

Choose `tool-grip` or `tool-tip` in the new viewer. The line shows where those points sit. The actor's pixels stay unchanged. Render your prop separately in the game. With several props, pass the weapon ID from the saved project, for example `--weapon w1`. Give each pair a new prefix with `--name`.

The importer uses the selected joint's inverse transform, including its scale. The grip offset follows the editor's right and up axes. Positive depth goes away from the camera. A flat prop gives no information about blade roll. Its tip starts in the grip plane. Add `--tip-depth 0.12` for a tip 12 cm farther away than the grip. Confirm the result from two opposing views before committing to a placement.

A changed joint, a replaced image or a different take can invalidate an edit. Export a fresh pose from the intended pack. When trying new curves, first run `rebake` with `--drive` and save a new master. Take the placement pose from that master.

## Deliver the reviewed art

```sh
glb-to-2p5d deliver equipped --out game
glb-to-2p5d verify game --runtime
```

The game receives five aligned PNG layers and `manifest.json`. The exact sheet bytes, grid, playback times, layer conventions and projected sockets survive. The GLB, fitted curves, authoring plan, clip list, review notes and editor projects stay behind. Keep the printed receipt with the private master. Compare its `runtime` value with the verifier's result after copying. The verifier rejects unexpected files. It cannot establish who made the package.

For a working library with review decisions, export just the current approvals.

```sh
glb-to-2p5d deliver shelf-02 --approved-only --out release
glb-to-2p5d verify release --runtime
```

A batch writes `runtime.json` plus one folder per approved take under `packs/`. Changed, rejected and undecided revisions stay out. If none qualify, the command stops without creating the destination. Keep socket names and take IDs suitable for distribution. Runtime folders lack the inputs needed to rebake a pose. Retain the originals.

## Sprite Motion v3

For animated image references in [Sprite Motion](https://github.com/mcp-tool-shop-org/sprite-motion), add `--sprite-motion` when baking. Choose a clip by exact name or zero-based index and at least two frames. For the bundled case, run `npm run demo` and use the `case.glb` next to the generated `pack` directory.

```sh
node src/cli.js bake case.glb --plan examples/case-plan.json --out case-motion --sprite-motion
```

Save your current work first. In the v3 placement editor, choose **Load project** and open `case-motion/sprite-motion.project.json`. The eight character cards each embed one animated direction. To see one view in an existing project, use **Upload sprite** with a file such as `motion/front_left.png`. Uploading a single image uses the editor's current placement settings. The generated project also restores the projected pivot and scale.

The transparent [animated PNGs](https://www.w3.org/TR/png-3/) use the lit layer. A loop repeats continuously. A one-shot reaches the last sample and holds. Browsers can impose minimum frame delays or restart a one-shot on reload. An image reader without animation support shows the first pose. Use `manifest.json` and the sheet for frame-accurate playback or attachment coordinates.

The project is a visual reference. Its origin is the projected tile pivot, with X right and Z up, in projected metres. It carries no editable rig or weapon animation. Do not use a tilted image to recover 3D joint positions. Keep the original GLB and manifest. Save a copy of large projects to disk because browser autosave has a size limit.

## Godot 4

Copy `integrations/godot/orthographic_pack.gd` into your project. Pass a real directory containing raw PNGs and the manifest. For an exported game stage the raw files as external data or in user storage. The loader expects trusted pack data. It draws the lit sheet unshaded on a camera-facing Sprite3D. Use an orthographic camera matching the plan.

```gdscript
const Pack = preload("res://orthographic_pack.gd")
func _ready():
    var info = Pack.load_lit("user://porter", $Sprite3D)
    if info.has("error"):
        push_error(info.error)
        return
    Pack.sample_pose($Sprite3D, 1, 0)
```

For elapsed time in seconds, call `Pack.sample_time(sprite, info, direction, seconds)` with the dictionary from `load_lit`. The reader selects the row at its playback start, holds the final drawing on a one-shot and wraps a loop. Explicit row selection remains available via `sample_pose`.

After choosing a row, `Pack.socket_local(sprite, info, "tool-grip")` returns metres right, up and toward the camera relative to the pivot, or `null` if no such attachment exists. Transform the result through the camera-facing basis before driving a separate 3D prop. Shader billboarding leaves child transforms unchanged.

Godot's centered sprite offset is (width/2 − pivotX, pivotY − height/2). A 96-pixel tile with pivot (48,84) uses (0,36). Set GODOT_BIN to your Godot console executable when running the tests to exercise the native reader.

For the optional offline viewer test set `PLAYWRIGHT_CORE` to the absolute path of a local Playwright Core `index.mjs`. If using an installed Chrome browser, also set `CHROME_CHANNEL=chrome`. The test opens a generated fixture with networking and GPU rendering disabled.

For Charter Worlds, use the file named in `charter.strip` with the turnaround-8dir codec. This transfers one color row. Current standee import needs a baked room, and its quad size and anchor must be calibrated separately. Keep the original manifest for timing and attachments.

## From one model to a library

Keep models and a small JSON recipe together. Build into a new directory each time. The following commands assume the working directory contains the GLB and the recipe. In a source checkout use `node src/cli.js` in place of `glb-to-2p5d`.

```sh
glb-to-2p5d recipe model.glb > motions.json
glb-to-2p5d library motions.json --out shelf-01
glb-to-2p5d verify shelf-01
```

The first command prints JSON. Redirect it only to a **new** filename. It uses the GLB filename and zero-based clip indices, including when two clips share a name. A model without animations gets a still. Before building, rename the asset and its moves, choose the right framing, and set timing. The starter proposes twelve samples with both endpoints. Use `loop: true` for a cycle. Check clip indices after a re-export.

For an example with a working model, run `npm run demo` in a checkout. Open the printed library path. The demo writes a case, a recipe, a basic pack and a library containing a still and two animated takes. Edit the **recipe** beside the generated case to make another version.

### Recipe example

```json
{
  "format": "glb-to-2p5d/recipe-1",
  "title": "Cargo workshop",
  "assets": [{
    "id": "case",
    "name": "Equipment case",
    "kind": "Prop",
    "tags": ["cargo"],
    "source": "case.glb",
    "plan": { "pivot": [48, 71] },
    "motions": [
      { "id": "closed" },
      { "id": "unlatch", "clip": "Unlatch", "frames": 8, "loop": true, "spriteMotion": true },
      { "id": "unlatch", "take": "smooth", "clip": 0, "frames": 17, "tags": ["detail"] }
    ]
  }]
}
```

Use one asset per interchangeable set. Each motion has an ID. Each take defaults to `main`. The second entry above becomes `packs/case/unlatch/main/`. Use 1–48 lowercase ASCII letters, digits, hyphens or underscores per ID, starting with a letter or digit. Avoid reserved device names. Give separate projections their own asset IDs. Changing a display name or moving a source file need not change a take's ID.

- **Asset fields** include `id`, `motions`, and optional `name`, `kind`, `source`, `tags`, `plan`, `spriteMotion`. The plan holds common bake settings. Put `clip`, `frames`, `loop`, `poses` and `paint` on individual motions as needed. Use an asset-wide Sprite Motion default only for animated sets, or disable it on individual stills.
- **Motion fields** include `id`, optional `take`, `tags`, `note`, `approved` or `rejected`, plus the timing fields. Override `source` to combine several GLBs. Override `spriteMotion` to export eight animated PNGs and a v3 reference project for that take. Keep source paths relative to the recipe with forward slashes. Use regular files and folders beneath it. Parent traversal, absolute paths and symlinks are rejected.
- **Existing packs** can supply a complete motion, for example `{ "id": "idle", "pack": "previous/idle" }`. Omit timing, source and Sprite Motion settings on that motion. The pack keeps its own settings and must match any explicit shared plan fields. The builder checks the file inventory and digests and copies only the manifest and declared outputs. **Importing a rig pack also copies its embedded GLB and curves.** Neighbouring drafts stay behind.
- **Shared framing** includes tile size, pivot, origin, scale, pixels per metre, model front, elevation and camera yaw. Every pack has eight columns in the same order. Compare floor contact by eye, especially when mixing GLBs. A shared pivot cannot fix a wandering root bone.

### Mark important frames

Add `"markers": [{ "name": "Lid up", "frame": 5 }]` to a motion. Frame numbers start at one, like the viewer. Select a marker under either take to pause both at that point. A marker beyond the last frame stops the build. Check the labels again after changing the timing. Markers travel in the library index and leave the baked pack unchanged.

### Review takes offline

Pause at a useful instant and choose **Link to moment**. The link restores the selected take, any comparison take, camera direction, synchronization mode and playback time. Local links work where the same library files are available.

Open `index.html` directly. Search words across names, IDs, tags, clip names and notes. Combine filters for kind, asset, tag and review state. The selected take stays visible when a filter finds no results. Use **Pin for comparison** and select a second take. The reference stays on the left. Change direction, sheet layer and ground together. The pivot cross marks the tile anchor. **Fit** scales to the available space. Fixed zoom maintains integer CSS pixel sizes and allows scrolling. Use browser zoom 100% when judging pixels.

Choose **All views** to inspect the same drawing in eight directions. Select a tile to inspect it in the main view. **1× check** keeps clean native-size copies on two grounds and a silhouette below the main drawing. **Onion skin** tints the previous pose blue and the next amber. Only loops wrap their neighbours across the seam. The reference copies stay clear of the ghost poses and pivot. Check the labels for source seconds and individual hold lengths.

**Real time** shows both takes at their authored speeds. **Match phase** stretches the shorter cycle across the longer one. Compare contact poses there, then return to real time to judge pace. Frame buttons step the selected take, or the animated reference when the selection is still. A one-shot holds its final pose. The lit sheet and sample times drive the viewer. Animated PNGs are convenient references and their playback can vary by application.

Use **Copy project path** locally, then open the file in Sprite Motion. When hosted, the project link downloads a copy. These are animated image references. Edit skeletal animation at its source. Use the manifest next to each sheet for Godot or for projected sockets.

### Preserve decisions and rebuild

In **Revision and source**, copy the full revision into the motion's `approved` or `rejected` string and put your reason in `note`. A revision is the SHA-256 of the exact pack manifest, which records file digests. Keep the old library if you want to retain the old art. A recorded review alone cannot recover its pixels. To keep two versions side by side, give the new one a different take ID and import the old pack.

```sh
glb-to-2p5d library motions.json --out shelf-02 --reuse shelf-01
glb-to-2p5d verify shelf-02
```

Rebuilding picks up the decision. A matching revision displays the decision. A different revision displays **changed** and retains the prior review hash. A motion without a decision displays **unreviewed**. An approved revision tracks the pack, including the recorded tool versions. A fresh bake after a tool upgrade may therefore need review.

Reuse checks ID, source bytes, effective plan, tool versions and Sprite Motion setting. An eligible pack is verified and copied, so the previous directory can be archived independently. Tags and notes can change without rendering again. Changed or new inputs bake normally. A damaged matching pack stops the build. To recover, repair that copy or omit `--reuse` to bake from source.

**Sharing.** Move the finished directory as a unit. The sorted `library.json` contains relative paths, timing, sockets, provenance and review metadata for tools. The viewer needs no server. Ordinary bakes leave the GLB and recipe outside the library. Importing a pack created with `--keep-rig` includes its GLB and any motion curves. The library includes the notes, clip names and metadata you supplied. Check them before sharing.

**Verification.** The verifier checks the index and viewer against `checksums.json`, then compares each indexed pack's revision, inventory, file hashes, sheet dimensions, timing and framing. Extra unrelated files are outside the index. The checks detect accidental changes. They cannot authenticate a library from another party. Use only trusted material. A failed batch publishes no partial library.

## Operations

A successful call prints one JSON result. Input errors use exit 1, runtime failures use 2 and success uses 0. There is no partial-success mode. Error output is JSON with code, message, hint and retryable. Normal logging is the only level. No debug dumps or background services. To retry, fix the reported input and choose a fresh output path. A killed process may leave a temporary .sprite- directory beside the target. Inspect it before removing only that failed staging directory.
