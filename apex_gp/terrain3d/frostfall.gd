@tool
extends Terrain3D

const MAP = "../src/content/terrain/frostfall.r16"
const SIZE = 512
const SPACING = 6.0

@export_tool_button("Import Frostfall heightmap") var import_action = import_map
@export_tool_button("Export edited terrain to v3") var export_action = export_map

func import_map():
	var image = Terrain3DUtil.load_image(ProjectSettings.globalize_path("res://").path_join(MAP), 0, Vector2(0, 900), Vector2i(SIZE, SIZE))
	if image:
		var maps: Array[Image] = [image, null, null]
		data.import_images(maps, Vector3(-1536, 0, -1536))

func export_map():
	var bytes = PackedByteArray()
	bytes.resize(SIZE * SIZE * 2)
	for z in SIZE:
		for x in SIZE:
			var h = data.get_height(Vector3((x-256)*SPACING, 0, (z-256)*SPACING))
			if not is_finite(h) or h < 0 or h > 900:
				push_error("Export stopped. The map requires complete coverage and elevations from 0 to 900 m.")
				return
			bytes.encode_u16((z*SIZE+x)*2, roundi(h / 900.0 * 65535.0))
	var file = FileAccess.open(ProjectSettings.globalize_path("res://").path_join(MAP), FileAccess.WRITE)
	if file:
		file.store_buffer(bytes)
