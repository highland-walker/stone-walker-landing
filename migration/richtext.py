"""Convert the HTML, shortcodes and standalone video URLs in the Stone Walker export."""
import re
from html.parser import HTMLParser


def node(kind, children, **data):
    return {"nodeType": kind, "data": data, "content": children}


def text(value, bold=False):
    return {"nodeType": "text", "value": value, "marks": [{"type": "bold"}] if bold else [], "data": {}}


class RichText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self.line = []
        self.bold = False
        self.href = None
        self.rows = None
        self.videos = 0

    def flush(self):
        if self.line:
            self.blocks.append(node("paragraph", self.line))
            self.line = []

    def video(self, key):
        self.flush()
        self.videos += 1
        link = node("hyperlink", [text(f"YouTube-Video {self.videos}")], uri=f"https://youtu.be/{key}")
        self.blocks.append(node("paragraph", [link]))

    def handle_starttag(self, tag, attrs):
        if tag in ("b", "strong"):
            self.bold = True
        elif tag in ("p", "div"):
            self.flush()
        elif tag == "br":
            self.line.append(text("\n"))
        elif tag == "a":
            self.href = dict(attrs)["href"]
            if not self.href.startswith(("https://", "mailto:", "tel:")):
                raise ValueError("Review unsupported link in export")
        elif tag == "iframe":
            key = re.search(r"youtube\.com/embed/([\w-]{11})", dict(attrs)["src"])
            if not key:
                raise ValueError("Unknown iframe")
            self.video(key[1])
        elif tag == "table":
            self.flush()
            self.rows = []
        elif tag == "tr":
            self.cells = []
        elif tag not in ("span", "tbody", "td"):
            raise ValueError(f"Review unsupported HTML element {tag}")

    def handle_endtag(self, tag):
        if tag in ("b", "strong"):
            self.bold = False
        elif tag == "a":
            self.href = None
        elif tag in ("p", "div"):
            self.flush()
        elif tag == "td":
            kind = "table-cell" if self.rows else "table-header-cell"
            self.cells.append(node(kind, [node("paragraph", self.line)]))
            self.line = []
        elif tag == "tr":
            self.rows.append(node("table-row", self.cells))
        elif tag == "table":
            self.blocks.append(node("table", self.rows))
            self.rows = None

    def handle_data(self, data):
        data = data.replace("\xa0", " ").replace("\r", "")
        for i, part in enumerate(data.split("\n")):
            if i and self.rows is None:
                self.flush()
            if not part.strip():
                continue
            video = re.fullmatch(r"https?://youtu\.be/([\w-]{11})", part.strip())
            if video:
                self.video(video[1])
            else:
                child = text(part, self.bold)
                self.line.append(node("hyperlink", [child], uri=self.href) if self.href else child)


def convert(source):
    parser = RichText()
    parser.feed(re.sub(r"\[/?su_table\]", "", source))
    parser.close()
    parser.flush()
    return node("document", parser.blocks)


def plain(node):
    if node["nodeType"] == "text":
        return node["value"]
    return (" " if node["nodeType"] == "document" else "").join(plain(n) for n in node["content"])
