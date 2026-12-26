"""Read an LVGL C font source: glyph coverage, metrics and kerning."""
import hashlib
import re


def number(text, field):
    return int(re.search(r"\." + field + r"\s*=\s*(-?\d+)", text)[1])


def factory_font(path):
    text = path.read_text()
    bitmap_text = re.search(r"glyph_bitmap\[\]\s*=\s*\{(.*?)\};", text, re.S)[1]
    bitmap = bytes(int(value, 16) for value in re.findall(r"0x([0-9a-fA-F]+)", bitmap_text))
    descriptor_text = re.search(r"glyph_dsc\[\]\s*=\s*\{(.*?)\};", text, re.S)[1]
    descriptors = [{field: number(entry, field) for field in ("bitmap_index", "adv_w", "box_w", "box_h", "ofs_x", "ofs_y")}
                   for entry in re.findall(r"\{([^}]+)\}", descriptor_text)]
    ranges = re.findall(r"\.range_start\s*=\s*(\d+).*?\.range_length\s*=\s*(\d+).*?\.glyph_id_start\s*=\s*(\d+).*?\.unicode_list\s*=\s*(\w+).*?\.glyph_id_ofs_list\s*=\s*(\w+)", text, re.S)
    bpp = number(text, "bpp")
    glyphs = {}
    for start, length, first, unicode_name, offset_name in ranges:
        offsets = None
        if offset_name != "NULL":
            offset_text = re.search(offset_name + r"\[\]\s*=\s*\{(.*?)\}", text, re.S)[1]
            offsets = [int(value.strip(), 0) for value in offset_text.split(",") if value.strip()]
        unicode_offsets = None
        if unicode_name != "NULL":
            unicode_text = re.search(unicode_name + r"\[\]\s*=\s*\{(.*?)\}", text, re.S)[1]
            unicode_offsets = [int(value.strip(), 0) for value in unicode_text.split(",") if value.strip()]
        codes = [(int(start) + offset, index) for index, offset in enumerate(unicode_offsets)] if unicode_offsets is not None else [(codepoint, codepoint - int(start)) for codepoint in range(int(start), int(start) + int(length))]
        for codepoint, mapped_index in codes:
            if codepoint < 32:
                continue
            relative = mapped_index
            if offsets is not None and relative > 0 and offsets[relative] == 0:
                continue
            gid = int(first) + (offsets[relative] if offsets is not None else relative)
            descriptor = descriptors[gid]
            width, height = descriptor["box_w"], descriptor["box_h"]
            begin = descriptor["bitmap_index"]
            coverage = []
            for index in range(width * height):
                bit = index * bpp
                value = (bitmap[begin + bit // 8] >> (8 - bpp - bit % 8)) & ((1 << bpp) - 1)
                coverage.append(value * 255 // ((1 << bpp) - 1))
            glyphs[codepoint] = {"gid": gid, "width": width, "height": height, "x": descriptor["ofs_x"],
                                "y": -(height + descriptor["ofs_y"]), "advance16": descriptor["adv_w"],
                                "advance": (descriptor["adv_w"] + 8) >> 4, "coverage": coverage}
    kerning = []
    if number(text, "kern_scale") != 0:
        def array(name):
            body = re.search(name + r"\[\]\s*=\s*\{(.*?)\};", text, re.S)[1]
            body = re.sub(r"/\*.*?\*/", "", body, flags=re.S)
            return [int(value.strip(), 0) for value in body.split(",") if value.strip()]
        left_classes = array("kern_left_class_mapping")
        right_classes = array("kern_right_class_mapping")
        values = array("kern_class_values")
        right_count = number(text, "right_class_cnt")
        scale = number(text, "kern_scale")
        for left_cp, left in glyphs.items():
            for right_cp, right in glyphs.items():
                lc, rc = left_classes[left["gid"]], right_classes[right["gid"]]
                if lc and rc:
                    adjustment = (values[(lc - 1) * right_count + rc - 1] * scale) >> 4
                    if adjustment:
                        kerning.append({"left": left_cp, "right": right_cp, "adjustment16": adjustment})
    return {"kerning": kerning, "bpp": bpp, "lineHeight": number(text, "line_height"), "baselineFromBottom": number(text, "base_line"),
            "kernScale": number(text, "kern_scale"), "glyphs": glyphs,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
