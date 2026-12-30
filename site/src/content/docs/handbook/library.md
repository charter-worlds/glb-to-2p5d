---
title: Motion libraries
description: Collect multiple takes, compare clips, retain reviews and rebuild changed assets.
sidebar:
  order: 4
---

[Open the interactive library](/glb-to-2p5d/library/) or [download the case and recipe](/glb-to-2p5d/case.tar.gz). After extracting the archive, run the library and verify commands in the example directory. The example already includes motions.json.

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

**Sharing.** Move the finished directory as a unit. The sorted `library.json` contains relative paths, timing, sockets, provenance and review metadata for tools. The viewer needs no server. Importing an editable pack includes its GLB and any motion curves. Use the approved delivery workflow in [Rig and placement](../rig/) to keep masters out of a game. The library includes the notes, clip names and metadata you supplied. Check them before sharing.

**Verification.** The verifier checks the index and viewer against `checksums.json`, then compares each indexed pack's revision, inventory, file hashes, sheet dimensions, timing and framing. Extra unrelated files are outside the index. The checks detect accidental changes. They cannot authenticate a library from another party. Use only trusted material. A failed batch publishes no partial library.
