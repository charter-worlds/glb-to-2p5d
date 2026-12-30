---
title: From a model to a sprite
description: Use one cargo case to check scale, direction and animation before you bake a larger set.
sidebar:
  order: 0
---

A sprite sheet has two axes. Read across a row to turn the model and down a column to advance time. The case below is the first row of an eight-frame animation.

![Front, front left, left, back left, back, back right, right and front right views of a case](/glb-to-2p5d/example/pack/turnaround.png)

[Try the interactive viewer](/glb-to-2p5d/) or [download the example](/glb-to-2p5d/case.tar.gz). The archive includes the original GLB, the bake plan, a finished pack and its license.

## Three checks before you commit to a sheet

1. **Look at the feet or base.** Rotate the case. A fixed point on the floor should stay put, even when the silhouette gets narrower. Use [framing and scale](./framing/) if your model appears to walk in a circle.
2. **Watch a moving part.** Follow the brass handle while the lid opens. The projected attachment point should follow its node. [Animation and sockets](./animation/) explains how to recover the coordinates.
3. **Test at game size.** An enlarged review image can hide a weak silhouette. [Open the pack in Godot](./godot/) to judge the result at native resolution.

## Pick a starting point

- [Bake the example](./getting-started/) with the GitHub release or a source checkout.
- [Keep a rig and return a placement](./rig/) from Sprite Motion. Check the exact drawing that goes into the game.
- [Compare and organize a motion library](./library/) with your original models or existing packs.
- [Read the output layers](./layers/) if you need unlit color or depth.
- [Check the command reference](./reference/) for limits, unsupported materials and failure recovery.
