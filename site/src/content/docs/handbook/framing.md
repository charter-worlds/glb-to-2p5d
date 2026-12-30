---
title: Framing and scale
description: Choose an origin, a pivot and a camera angle that work for every view.
sidebar:
  order: 2
---

## Choose the point that stays still

For a standing actor, use the ground between their feet. For a case, use the middle of its base. Supply that point as `origin` in the GLB's coordinates. The renderer projects it to the same `pivot` in every tile. The pivot is measured in pixel edges from the upper left, with Y increasing down the sheet.

The case has a deep base. It needs more room below its anchor than a standing actor does. Its plan moves the pivot from the default (48, 84) to (48, 71). That leaves 25 pixels for the front edge of the case.

## Keep two actors at the right relative size

Use the same `pixelsPerMeter` for both. With the default camera, a vertical 1.75 m segment projects to 64 pixels. The conversion uses the projected height of the vertical axis.

```text
projected pixels = height in metres × pixelsPerMeter × cos(elevation)
```

The default density is about 44.65 pixels per metre. Set `scale` to the number of metres per source unit. A model authored in centimetres needs `0.01` if its exporter kept those numeric units. Check the rest bounds before applying a second conversion.

## Make room for a moving silhouette

If a raised lid or hand clips the top of the tile, increase the tile size before changing the actor's scale. This example holds the anchor 16 pixels above the bottom.

```json
{ "size": 128, "pivot": [64, 112], "elevation": 35, "cameraYaw": 45 }
```

If you omit the pivot, the converter rounds half the width and seven eighths of the height to the nearest pixel edge. A size of 101 yields (51, 88). Explicit pivot coordinates must be integers.

## Match the floor

The camera looks down from the horizon. At 45° yaw, a 30° elevation gives a 2:1 floor diamond. The default 35° gives about 1.74:1. Set `front` to the source heading measured from +Z toward +X. Column zero faces the viewer. The other columns advance toward screen left in 45° steps.
