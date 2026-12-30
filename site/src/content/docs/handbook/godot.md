---
title: Load a Sprite3D in Godot 4
description: Load the example pack, select a direction and play the eight poses in Godot.
sidebar:
  order: 5
---

## Prepare the files

1. Download the [reader for v1.0.3](https://github.com/charter-worlds/glb-to-2p5d/blob/v1.0.3/integrations/godot/orthographic_pack.gd) and save the raw script at `res://orthographic_pack.gd`.
2. Open the project's user data folder in Godot. Copy the example's `pack` folder there as `case`. The reader needs raw files at `user://case/manifest.json` and `user://case/lit.png`.
3. Add a Node3D with a child called Sprite3D and an orthographic Camera3D pointed at the case. Match the bake elevation and yaw. Attach this script to the Node3D.

```gdscript
extends Node3D

const Pack = preload("res://orthographic_pack.gd")
var elapsed := 0.0

func _ready() -> void:
    var data := Pack.load_lit("user://case", $Sprite3D)
    if data.has("error"):
        push_error(data.error)
        set_process(false)

func _process(delta: float) -> void:
    elapsed = fmod(elapsed + delta, 1.0)
    var row := int(elapsed * 8.0)
    Pack.sample_pose($Sprite3D, 1, row)
```

The case uses a one-second loop. Column 1 shows the front left. For other clips, select rows using `animation.times`, `duration` and `loop` in the manifest. The reader returns false for an out-of-range row or column.

## Check registration

The reader sets eight horizontal frames, one vertical frame per pose, nearest filtering, billboarding and an unshaded material. The centered offset is (half width − pivot X, pivot Y − half height). The case uses (0, 23). A default 96-pixel actor uses (0, 36).

If the sprite is blurry, check the camera's pixel density and viewport scaling. If it disappears after export, check that both raw files are available in an external folder or user storage. Imported project textures can be remapped by Godot.

## Match an attachment to the drawing

Load a working pack or the `runtime` directory in the sample. Keep the dictionary returned by `load_lit` as `info`. In your update function, sample time before asking for a socket.

```gdscript
if Pack.sample_time($Sprite3D, info, 1, elapsed):
    var handle = Pack.socket_local($Sprite3D, info, "handle")
    if handle is Vector3:
        print(handle)
```

The result gives metres right, up and toward the camera relative to the pivot. A missing point returns `null`. The helper follows individually timed holds and the current view. For a separate 3D prop, first transform these coordinates through your camera-facing basis. The sprite's billboard shader rotates the drawing independently of child nodes.
