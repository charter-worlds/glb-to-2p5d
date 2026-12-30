---
title: CLI reference and recovery
description: Inspect compatible files, validate a plan and handle conversion errors.
sidebar:
  order: 6
---

## Commands

```sh
glb-to-2p5d --help
glb-to-2p5d --version
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites --plan plan.json
glb-to-2p5d bake model.glb --out animated --plan clip.json --sprite-motion
glb-to-2p5d bake model.glb --out rig --plan clip.json --keep-rig
glb-to-2p5d keys rig
glb-to-2p5d pose rig --row 0 --view right --out reference
glb-to-2p5d review rig --out poses
glb-to-2p5d attach rig --project placed.json --out equipped
glb-to-2p5d rebake equipped --drive curves.json --out retimed
glb-to-2p5d deliver retimed --out game
glb-to-2p5d verify game --runtime
glb-to-2p5d recipe model.glb > motions.json
glb-to-2p5d library motions.json --out first
glb-to-2p5d library motions.json --out second --reuse first
glb-to-2p5d verify second
```

`inspect` reads the default scene and prints metadata as JSON. `bake` accepts `-o` for the required new directory and `-p` for an optional JSON plan. Omitting the plan selects a single rest pose. Use a different output directory for each attempt.

Use [Motion libraries](../library/) to build several packs in one operation, check an existing collection or compare revisions. The Sprite Motion option requires at least two frames from a named or indexed clip. The exported project contains eight animated image references with the original scale and pivot.

See [Rig and placement](../rig/) for exact animation keys, projected pose projects and approved deliveries. For rotation fitting, run the optional Python adapter in an Armature environment. Playback of saved curves uses Node alone. The [offline guide](https://github.com/charter-worlds/glb-to-2p5d/blob/v1.0.3/docs/guide.md) includes the settings and fit contract.

## Check a performance

Run the following in a folder containing the relevant inputs. Each command creates a new output directory or writes JSON to standard output.

```sh
glb-to-2p5d probe model.glb --plan clip.json --checks checks.json --out study --pins
glb-to-2p5d direct model.glb --score direction.json --out takes
glb-to-2p5d rehearse model.glb --score passage.json --out playback
glb-to-2p5d paint clean-pack --sheet corrected.png > painted.json
```

`probe` measures contacts and trajectories. Adding `--pins` embeds the mesh in the page so an artist can pick a point. Keep that page private. `direct` makes variations on a source performance. `rehearse` combines poses into full takes. `paint` records RGB edits against the clean sheet and refuses changes to transparency. Check the final timing before painting.

## Plan limits

| Key | Values |
| --- | --- |
| `size` | 16–512 integer pixels per side. Default 96. |
| `pivot`, `origin` | Two integer tile coordinates and three source coordinates, respectively. |
| `scale`, `pixelsPerMeter` | Metres per source unit from 0.000001 to 1,000,000 and density from 0.01 to 100,000. |
| `elevation`, `cameraYaw`, `front` | Elevation 0–90°. Yaw and source heading −360° to 360°. |
| `samples`, `edge` | 1–4 samples per axis. Use `coverage` for partial alpha or `cutout` for a hard threshold. |
| `clip`, `frames`, `loop` | Clip name or index, 1–64 samples and a boolean. Select a clip for a loop or multiple rows. |
| `sockets` | Up to 64 named attachments. Each node must resolve exactly once. |
| `poses` | 2–64 source times with a separate integer `holdMs` of 1–65,535 per drawing. |
| `morphs` | Up to 128 mesh and target pairs per list. Weights range from 0 to 1. |

The grid must fit within 8,388,608 pixels. Multiply tile width by tile height, eight views and the number of rows. A 512-pixel tile permits four rows.

## Common failures

- **Model rejected.** Use a complete binary glTF 2.0 file up to 256 MiB with embedded PNG, JPEG or static WebP images and triangles. Declare WebP with `EXT_texture_webp`. Export opaque or masked materials. External resources, BLEND, Draco, meshopt, Basis and instancing are unsupported.
- **Tile overflow.** Check the [origin and pivot](../framing/). Increase the tile size or move the anchor. All eight directions must fit.
- **Output already exists.** Keep the previous pack and choose a fresh destination. A killed process can leave a temporary `.sprite-` folder beside the target. Inspect it before removing any failed staging files.

## Automation

Success exits with 0. An input error exits with 1 and a runtime error with 2. Errors go to standard error as JSON with `code`, `message`, `hint` and `retryable`. A failed bake produces no usable partial pack.

Run the converter as a regular user on trusted assets. Complex models can exhaust memory. Inspect the source metadata and asset rights before sharing files. See the [security policy](https://github.com/charter-worlds/glb-to-2p5d/blob/main/SECURITY.md) for reporting instructions.
