# From a GLB to a sprite

Use a trusted, self-contained GLB 2.0 master. Start with `npm ci` in a checkout. For a GitHub release, install the attached tarball with `npm install --global ./glb-to-2p5d-1.0.1.tgz` and use `glb-to-2p5d` in place of `node src/cli.js`.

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
- Set clip by exact name or numeric index. A single sample uses time zero. A loop uses i × duration / frames. One-shots include both endpoints when there are multiple frames. Select 1–64 frames, up to 8 megapixels total. The converter preserves source root motion. Verify stance and loop seams visually.
- A socket samples a node or bone and a node-local offset. Its output is fractional tile X, tile Y, and signed metres toward camera. Entries and silhouette bounds are row-major. Socket positions alone do not determine whether an object is hidden behind the body.

## Read a pack

The manifest records SHA-256 hashes, camera, sample times, warnings, projected metadata and a shared depth range across all rows and columns. Every sheet has eight columns and a common straight alpha. The review sheet enlarges the first pose. The separate turnaround strip for animated packs contains only that pose.

| PNG | Interpretation |
| --- | --- |
| albedo | sRGB base color, texture and vertex color |
| normal | Linear camera-space surface normal, decoded as 2 × RGB − 1, right, up, toward viewer |
| mask | Linear R occlusion, G roughness and B clamped peak emission. Missing occlusion defaults to 1 |
| depth | Linear grayscale, white nearer. Interpolate from depth.min to depth.max. One visible surface per sample |
| lit | sRGB warm inspection light, separate from unlit channels |

This is a CPU triangle renderer with supersampled nearest texture reads. It accepts opaque or masked geometry with embedded PNG or JPEG. Use the Facet PNG master, or a baked Armature GLB with its original clip names. External files, BLEND, Draco, meshopt, Basis and instancing are unsupported. Materials are reduced to core channels. The output omits tangent normal detail, metalness, colored emission and cast shadows. It does not simulate a full PBR renderer. Keep rights and license records with the source asset.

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

Godot's centered sprite offset is (width/2 − pivotX, pivotY − height/2). A 96-pixel tile with pivot (48,84) uses (0,36). Set GODOT_BIN to your Godot console executable when running the tests to exercise the native reader.

For Charter Worlds, use the file named in `charter.strip` with the turnaround-8dir codec. This transfers one color row. Current standee import needs a baked room, and its quad size and anchor must be calibrated separately. Keep the original manifest for timing and attachments.

## Operations

A successful call prints one JSON result. Input errors use exit 1, runtime failures use 2 and success uses 0. There is no partial-success mode. Error output is JSON with code, message, hint and retryable. Normal logging is the only level. No debug dumps or background services. To retry, fix the reported input and choose a fresh output path. A killed process may leave a temporary .sprite- directory beside the target. Inspect it before removing only that failed staging directory.
