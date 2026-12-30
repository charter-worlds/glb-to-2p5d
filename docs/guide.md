# From a GLB to a sprite

Use a trusted, self-contained GLB 2.0 master. Start with `npm ci` in a checkout. For a GitHub release, install the attached tarball with `npm install --global ./glb-to-2p5d-1.0.2.tgz` and use `glb-to-2p5d` in place of `node src/cli.js`.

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

- **Asset fields** include `id`, `motions`, and optional `name`, `kind`, `source`, `tags`, `plan`, `spriteMotion`. The plan holds common bake settings. Put `clip`, `frames` and `loop` on each motion. Use an asset-wide Sprite Motion default only for animated sets, or disable it on individual stills.
- **Motion fields** include `id`, optional `take`, `tags`, `note`, `approved` or `rejected`, plus the timing fields. Override `source` to combine several GLBs. Override `spriteMotion` to export eight animated PNGs and a v3 reference project for that take. Keep source paths relative to the recipe with forward slashes. Use regular files and folders beneath it. Parent traversal, absolute paths and symlinks are rejected.
- **Existing packs** can supply a complete motion, for example `{ "id": "idle", "pack": "previous/idle" }`. Omit timing, source and Sprite Motion settings on that motion. The pack keeps its own settings and must match any explicit shared plan fields. The builder checks the file inventory and digests and copies only the manifest and declared outputs. It never copies the GLB, the recipe or neighbouring drafts.
- **Shared framing** includes tile size, pivot, origin, scale, pixels per metre, model front, elevation and camera yaw. Every pack has eight columns in the same order. Compare floor contact by eye, especially when mixing GLBs. A shared pivot cannot fix a wandering root bone.

### Mark important frames

Add `"markers": [{ "name": "Lid up", "frame": 5 }]` to a motion. Frame numbers start at one, like the viewer. Select a marker under either take to pause both at that point. A marker beyond the last frame stops the build. Check the labels again after changing the timing. Markers travel in the library index and leave the baked pack unchanged.

### Review takes offline

Open `index.html` directly. Search words across names, IDs, tags, clip names and notes. Combine filters for kind, asset, tag and review state. The selected take stays visible when a filter finds no results. Use **Pin for comparison** and select a second take. The reference stays on the left. Change direction, sheet layer and ground together. The pivot cross marks the tile anchor. Zoom is limited by the space available.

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

**Sharing.** Move the finished directory as a unit. The sorted `library.json` contains relative paths, timing, sockets, provenance and review metadata for tools. The viewer needs no server. The original GLBs and editable recipe stay separately with the author. The library includes the notes, clip names and metadata you supplied. Check them before sharing.

**Verification.** The verifier checks the index and viewer against `checksums.json`, then compares each indexed pack's revision, inventory, file hashes, sheet dimensions, timing and framing. Extra unrelated files are outside the index. The checks detect accidental changes. They cannot authenticate a library from another party. Use only trusted material. A failed batch publishes no partial library.

## Operations

A successful call prints one JSON result. Input errors use exit 1, runtime failures use 2 and success uses 0. There is no partial-success mode. Error output is JSON with code, message, hint and retryable. Normal logging is the only level. No debug dumps or background services. To retry, fix the reported input and choose a fresh output path. A killed process may leave a temporary .sprite- directory beside the target. Inspect it before removing only that failed staging directory.
