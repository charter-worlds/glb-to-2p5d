---
title: Read the layers
description: Decode color, normals, material masks and shared depth in a sprite pack.
sidebar:
  order: 4
---

All five sheets share one grid and straight alpha. Sample them at the same coordinates with nearest filtering. Treat the three data sheets as linear values. Applying an sRGB conversion to them changes the numbers.

| File | Use |
| --- | --- |
| `lit.png` | Preview color in sRGB under a fixed warm light. A good first choice for an unshaded sprite. |
| `albedo.png` | Base color in sRGB, including texture and vertex color. Start here for custom lighting. |
| `normal.png` | Linear camera-space surface normals. Decode each channel as 2 × value − 1. The axes point right, up and toward the viewer. |
| `mask.png` | Linear red for occlusion, green for roughness and blue for clamped peak emission. Missing occlusion defaults to one. |
| `depth.png` | Linear grayscale. White is nearer. The range covers every tile in the pack. |

## Compare depth across frames

Ignore transparent pixels. For a normalized gray value `g`, the signed distance toward the viewer in metres is `min + g × (max − min)`. Read both endpoints from `manifest.depth`. The common range keeps a prop at a consistent distance as the scene turns.

A depth pixel records a visible surface. It cannot recover the hidden back of the case. Surface normals omit tangent-map detail. The material mask omits metalness and the hue of emitted light. Inspect the warnings in `manifest.source` before building a shader.

## Hand off a single row

`review.png` is a presentation image with a background. For a transparent eight-direction strip use the filename in `manifest.charter.strip`. This points to `turnaround.png` for animated assets or `lit.png` for a single pose. Charter Worlds uses that row for the turnaround. Calibrate its standee size and anchor in a baked room. Keep the full pack for timed animation.
