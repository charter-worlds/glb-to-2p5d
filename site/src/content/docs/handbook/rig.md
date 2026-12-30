---
title: Rig and placement
description: Pick an exact pose, return a Sprite Motion prop to its joint and deliver approved render layers.
sidebar:
  order: 4
---

[Try the pose viewer](/glb-to-2p5d/poses/) or [download the cargo case](/glb-to-2p5d/case.tar.gz). The sample is included under the repository license.

## From one pose to a moving prop

An attachment is easiest to place when you can see the hand. A game needs to know where that attachment goes when the hand turns away. Pick one readable drawing, place a prop, then let the original joint carry the grip and tip across the animation.

### Inspect the handle

Unpack the example and open a terminal inside its `example` folder. The case has a hinged lid with a named handle. This exercise works offline. Choose new output names if you repeat it.

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d keys editable
glb-to-2p5d pose editable --key 1 --view front_right --out open-lid
```

In `preview/index.html`, step to row 4. Select **handle** and **2× around attachment**. Switch between front and side. The trace follows the attachment across all eight drawings in playback order. The depth readout increases toward the camera. **Save Sprite Motion pose** downloads the current drawing with its projected skeleton. The review file contains the drawings and joint data. Keep it with the working files.

The default overlay omits joints outside the drawing's bounding box. Select **All nodes** to inspect control roots. Saving a pose always includes every node.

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
