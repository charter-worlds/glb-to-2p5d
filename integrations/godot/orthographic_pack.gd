extends RefCounted
## Godot 4. Read a trusted pack from a filesystem directory in the editor or at runtime.
## Rows are time samples. Columns are relative views, starting with the subject facing us.

static func load_lit(folder: String, sprite: Sprite3D) -> Dictionary:
    var file := FileAccess.open(folder.path_join("manifest.json"), FileAccess.READ)
    if file == null:
        return {"error": "Cannot open manifest.json"}
    var value: Variant = JSON.parse_string(file.get_as_text())
    if typeof(value) != TYPE_DICTIONARY or value.get("format") != "glb-to-2p5d/1":
        return {"error": "Expected a glb-to-2p5d/1 manifest"}
    var size := int(value.get("tileSize", 0))
    var rows := int(value.get("rows", 0))
    var config: Dictionary = value.get("godot", {})
    var offset: Array = config.get("offset", [])
    var unit := float(config.get("pixelSize", 0.0))
    if size <= 0 or rows <= 0 or offset.size() != 2 or unit <= 0.0:
        return {"error": "Invalid sprite grid or scale"}
    var image := Image.load_from_file(folder.path_join("lit.png"))
    if image == null or image.get_size() != Vector2i(8 * size, rows * size):
        return {"error": "lit.png does not match the sprite grid"}
    sprite.texture = ImageTexture.create_from_image(image)
    sprite.centered = true
    sprite.offset = Vector2(offset[0], offset[1])
    sprite.pixel_size = unit
    sprite.hframes = 8
    sprite.vframes = rows
    sprite.frame = 0
    sprite.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    sprite.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
    sprite.shaded = false
    return value

static func sample_pose(sprite: Sprite3D, direction: int, row: int) -> bool:
    if row < 0 or row >= sprite.vframes or direction < 0 or direction >= sprite.hframes:
        return false
    sprite.frame_coords = Vector2i(direction, row)
    return true

## Use playback starts, including individually timed holds. Source key times are for editing.
static func sample_time(sprite: Sprite3D, info: Dictionary, direction: int, seconds: float) -> bool:
    if not is_finite(seconds) or seconds < 0.0:
        return false
    var animation: Dictionary = info.get("animation", {})
    var times: Array = animation.get("times", [])
    if times.is_empty() or times.size() != sprite.vframes or times[0] != 0:
        return false
    var duration := float(animation.get("duration", 0.0))
    if not is_finite(duration) or duration < 0.0:
        return false
    if animation.get("loop", false):
        if duration <= 0.0:
            return false
        seconds = fposmod(seconds, duration)
    var row := 0
    for i in range(1, times.size()):
        var start := float(times[i])
        if not is_finite(start) or start <= times[i - 1] or start > duration:
            return false
        if seconds >= start:
            row = i
    return sample_pose(sprite, direction, row)

## Return the current attachment in the billboard's right/up/toward basis.
## The shader rotates the sprite, not its children. Null means no usable point.
static func socket_local(sprite: Sprite3D, info: Dictionary, socket: String) -> Variant:
    var table: Array = info.get("sockets", [])
    var pivot: Array = info.get("pivot", [])
    if table.size() != sprite.hframes * sprite.vframes or pivot.size() != 2:
        return null
    var point: Variant = table[sprite.frame].get(socket)
    if typeof(point) != TYPE_ARRAY or point.size() != 3:
        return null
    return Vector3((point[0] - pivot[0]) * sprite.pixel_size, (pivot[1] - point[1]) * sprite.pixel_size, point[2])
