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
