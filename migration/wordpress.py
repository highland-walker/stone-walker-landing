"""Read the phpMyAdmin backup as data, without executing SQL or booting WordPress."""
from pathlib import Path
import json
import os
import re
import zipfile
from collections import defaultdict

SQL = Path(os.getenv("WP_SQL_ZIP", "~/Downloads/dbs12514818.sql.zip")).expanduser()
OUTPUT = Path("src/data/demo")
STAGING = Path(".migration")
FIELD = re.compile(r"'((?:[^'\\]|\\.)*)'|(NULL|[-.\d]+)")
ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "0": "\0", "Z": chr(26)}
# Only the live tables used by this site's public pages. Ignore the older _wp_posts.
META = {"_elementor_data", "_wp_attached_file"}


def save(folder, name, data):
    folder.mkdir(exist_ok=True, parents=True)
    (folder / (name + ".json")).write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def read_dump():
    posts, options, meta = {}, {}, defaultdict(dict)
    table = None
    with zipfile.ZipFile(SQL) as archive:
        [sql] = [n for n in archive.namelist() if n.endswith(".sql")]
        for line in archive.open(sql):
            if line.startswith(b'INSERT INTO '):
                header = re.findall(r"\x60([^\x60]+)\x60", line.decode())
                name, fields = header[0], header[1:]
                table = name if name in ("wp_posts", "wp_postmeta", "wp_options") else None
                continue
            if not table or not line.startswith(b"("):
                continue
            values = [
                re.sub(r"\\(.)", lambda m: ESCAPES.get(m[1], m[1]), match[1])
                if match[1] is not None else match[2]
                for match in FIELD.finditer(line.decode())
            ]
            if len(values) != len(fields):
                raise ValueError(f"Unexpected phpMyAdmin row format in {table}")
            row = dict(zip(fields, values))
            if table == "wp_posts" and row["post_status"] == "publish" and not row["post_password"]:
                if row["post_type"] in ("page", "post", "elementor_library"):
                    posts[int(row["ID"])] = row
            elif table == "wp_postmeta" and row["meta_key"] in META:
                meta[int(row["post_id"])][row["meta_key"]] = row["meta_value"]
            elif table == "wp_options" and row["option_name"] in ("page_on_front", "blogname", "site_icon"):
                options[row["option_name"]] = row["option_value"]
            if line.rstrip().endswith(b";"):
                table = None
    return posts, options, meta


def widgets(elements):
    for element in elements:
        if "widgetType" in element:
            yield element["widgetType"], element["settings"]
        yield from widgets(element.get("elements", []))
