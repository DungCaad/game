import io
import json
import os
import struct
import sys
from pathlib import Path

from PIL import Image

GLB_MAGIC = 0x46546C67
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
MAX_TEXTURE_EDGE = 1536
WEAPON_TEXTURE_EDGE = 512
WEAPON_MODELS = {"weapons.glb", "simple_old_shotgun.glb", "ak-47.glb", "sniper.glb"}
SMALL_PROP_MODELS = {"source_engine_street_objects.glb"}
BUILDING_MODELS = {"home_1.glb", "store_shop.glb", "security_room__parking.glb"}


def align4(data):
    return data + b"\0" * ((-len(data)) % 4)


def pack_glb(path):
    raw = path.read_bytes()
    magic, version, total_length = struct.unpack_from("<III", raw, 0)
    if magic != GLB_MAGIC or version != 2 or total_length != len(raw):
        return 0, 0

    chunks = []
    offset = 12
    while offset < len(raw):
        length, kind = struct.unpack_from("<II", raw, offset)
        offset += 8
        chunks.append((kind, raw[offset:offset + length]))
        offset += length

    json_index = next((i for i, chunk in enumerate(chunks) if chunk[0] == JSON_CHUNK), None)
    bin_index = next((i for i, chunk in enumerate(chunks) if chunk[0] == BIN_CHUNK), None)
    if json_index is None or bin_index is None:
        return 0, 0

    document = json.loads(chunks[json_index][1].decode("utf-8").rstrip(" \t\r\n\0"))
    binary = chunks[bin_index][1]
    views = document.get("bufferViews", [])
    images = document.get("images", [])
    if not views or not images:
        return 0, 0

    # Keep packed normal, occlusion, and metallic/roughness maps lossless.
    protected_images = set()
    for material in document.get("materials", []):
        for slot in ("normalTexture", "occlusionTexture"):
            texture = material.get(slot)
            if texture:
                protected_images.add(texture.get("index"))
        pbr = material.get("pbrMetallicRoughness", {})
        texture = pbr.get("metallicRoughnessTexture")
        if texture:
            protected_images.add(texture.get("index"))
    texture_images = {
        texture_index: texture.get("source")
        for texture_index, texture in enumerate(document.get("textures", []))
    }
    protected_sources = {
        texture_images[index]
        for index in protected_images
        if index in texture_images and texture_images[index] is not None
    }

    is_weapon = path.parent.name == "weapons" and path.name in WEAPON_MODELS
    is_small_prop = path.parent.name == "map" and path.name in SMALL_PROP_MODELS
    is_building = path.parent.name == "map" and path.name in BUILDING_MODELS
    texture_edge = WEAPON_TEXTURE_EDGE if is_weapon or is_small_prop else 1024 if is_building else MAX_TEXTURE_EDGE
    jpeg_quality = 68 if is_weapon or is_small_prop else 78 if is_building else 87
    replacements = {}
    optimized_bytes = 0
    for image_index, image in enumerate(images):
        view_index = image.get("bufferView")
        if view_index is None or view_index >= len(views):
            continue
        view = views[view_index]
        if view.get("buffer", 0) != 0:
            continue
        start = view.get("byteOffset", 0)
        encoded = binary[start:start + view["byteLength"]]
        try:
            source = Image.open(io.BytesIO(encoded))
            source.load()
            original_width, original_height = source.size
            if max(source.size) > texture_edge:
                scale = texture_edge / max(source.size)
                source = source.resize((max(1, round(source.width * scale)),
                                        max(1, round(source.height * scale))), Image.Resampling.LANCZOS)

            has_alpha = "A" in source.getbands() and source.getchannel("A").getextrema()[0] < 255
            if source.mode == "P" and "transparency" in source.info:
                has_alpha = True
            use_jpeg = image_index not in protected_sources and not has_alpha

            output = io.BytesIO()
            if use_jpeg:
                source.convert("RGB").save(output, format="JPEG", quality=jpeg_quality, optimize=True)
                image["mimeType"] = "image/jpeg"
            else:
                if source.mode not in ("RGB", "RGBA", "L", "LA"):
                    source = source.convert("RGBA" if has_alpha else "RGB")
                source.save(output, format="PNG", optimize=True, compress_level=9)
                image["mimeType"] = "image/png"

            replacement = output.getvalue()
            if len(replacement) < len(encoded):
                replacements[view_index] = replacement
                optimized_bytes += len(encoded) - len(replacement)
            else:
                # The original remains smaller; restore its original type.
                image["mimeType"] = "image/png" if encoded.startswith(b"\x89PNG") else "image/jpeg"
        except Exception as error:
            print(f"Skipped unreadable image in {path.name}: {error}")

    if not replacements:
        return 0, 0

    rebuilt = bytearray()
    for index, view in enumerate(views):
        old_start = view.get("byteOffset", 0)
        old_data = binary[old_start:old_start + view["byteLength"]]
        data = replacements.get(index, old_data)
        while len(rebuilt) % 4:
            rebuilt.append(0)
        view["byteOffset"] = len(rebuilt)
        view["byteLength"] = len(data)
        rebuilt.extend(data)

    document["buffers"][0]["byteLength"] = len(rebuilt)
    json_data = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_data += b" " * ((-len(json_data)) % 4)
    bin_data = align4(bytes(rebuilt))
    new_chunks = []
    for kind, data in chunks:
        if kind == JSON_CHUNK:
            data = json_data
        elif kind == BIN_CHUNK:
            data = bin_data
        new_chunks.append(struct.pack("<II", len(data), kind) + data)
    result_length = 12 + sum(map(len, new_chunks))
    result = struct.pack("<III", GLB_MAGIC, 2, result_length) + b"".join(new_chunks)
    path.write_bytes(result)
    return len(raw), len(result)


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "dist")
    saved = total_before = total_after = 0
    for path in root.rglob("*.glb"):
        before, after = pack_glb(path)
        if not before:
            continue
        total_before += before
        total_after += after
        saved += before - after
        print(f"Optimized {path.relative_to(root)}: {before // 1024} KB -> {after // 1024} KB")
    print(f"Texture optimization saved {saved // (1024 * 1024)} MB across GLB assets.")


if __name__ == "__main__":
    main()
