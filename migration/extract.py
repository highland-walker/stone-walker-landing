from datetime import datetime, timezone
from html import unescape
import json
import re
import textwrap

from wordpress import OUTPUT, STAGING, read_dump, save, widgets
from richtext import convert, plain


ALT = {
    123: "Wappen des Stone Walker e.V.",
    131: "Schottischer Tartan",
    136: "Wurfgewichte beim Training",
    137: "Steinstoßen bei den Highland Games",
    142: "Die Stone Walker vor dem Schloss",
    143: "Highland Games – Gewichtweitwurf im roten Kilt",
    268: "Die Mannschaft beim Tauziehen",
    308: "Athletin beim Gewichtweitwurf",
    324: "Einzug der Mannschaften mit Fahnen",
    272: "Wettkampf auf dem Rasen in Schottland",
    309: "Baumstammüberschlag bei den Highland Games",
    276: "André Bonne beim Gewichtweitwurf",
    278: "Gewichtshochwurf über die Latte",
    277: "Siegerehrung auf der Bühne",
    323: "Athlet beim Wurf auf dem Wettkampffeld",
}


def stamp(value):
    return datetime.fromisoformat(value).replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


def article(p):
    body = convert(p["post_content"])
    summary = " ".join((p["post_excerpt"] or plain(body)).split())
    # Use the first narrative paragraph in the archive, skipping the repeated event header.
    if p["ID"] == "370":
        summary = plain(body["content"][2])
    if p["ID"] == "342":
        summary = "Sechs Videos von den 11. Scottish Highland Games in Radeberg."
    # Compare visible prose independent of the Rich Text conversion.
    original = re.sub(r"<[^>]*>|https://youtu\.be/[\w-]{11}|\[/?su_table\]", "", p["post_content"])
    normalized = re.sub(r"YouTube-Video \d+", "", plain(body))
    if "".join(unescape(original).split()) != "".join(normalized.split()):
        raise ValueError(f"Text mismatch in published article {p['ID']}")
    return {
        "wpId": int(p["ID"]), "title": unescape(p["post_title"]), "slug": p["post_name"],
        "publishDate": stamp(p["post_date_gmt"]), "updatedDate": stamp(p["post_modified_gmt"]),
        "excerpt": textwrap.shorten(summary, width=180, placeholder=" …"), "content": body,
    }


def extract():
    posts, options, meta = read_dump()
    articles = sorted([article(p) for p in posts.values() if p["post_type"] == "post"],
                      key=lambda item: item["publishDate"], reverse=True)
    if len(articles) != 12:
        raise ValueError(f"Expected 12 public articles in dbs12514818, found {len(articles)}")
    front = int(options["page_on_front"])
    if front not in posts or 67 not in posts:
        raise ValueError("Check published homepage and Impressum")
    home = json.loads(meta[front]["_elementor_data"])

    def settings(kind):
        return [s for k, s in widgets(home) if k == kind]

    def image(n):
        return "sw-media-" + str(n)

    testimonial = settings("testimonial")[0]
    headings = [re.sub(r"\s+", " ", re.sub("<[^>]+>", " ", s["title"])) for s in settings("heading")]
    quote = settings("blockquote")[0]["blockquote_content"]
    socials = [item.get("link", {}).get("url") for item in settings("social-icons")[0]["social_icon_list"]]
    legal = next(s["editor"] for k, s in widgets(json.loads(meta[67]["_elementor_data"])) if k == "text-editor")
    cards, photos = settings("call-to-action"), settings("image")
    gallery = [image(slide["image"]["id"]) for slide in settings("media-carousel")[0]["slides"]]

    save(OUTPUT, "posts", articles)
    save(OUTPUT, "settings", {
        "title": options["blogname"], "email": re.search(r'mailto:([^"]+)', legal)[1],
        "facebook": next(u for u in socials if u and "facebook.com" in u),
        "youtube": next(u for u in socials if u and "youtube.com" in u),
        "crest": image(options["site_icon"]), "tartan": image(131),
    })
    save(OUTPUT, "homepage", {
        "title": testimonial["testimonial_job"], "welcome": testimonial["testimonial_content"],
        "quote": " ".join(re.sub("<[^>]+>", " ", quote).split()),
        "intro": "Wir sind der Stone Walker e.V. aus Fürstenwalde an der Spree. Bei uns treffen schottische Highland Games auf Brandenburger Mannschaftsgeist. Gemeinsam trainieren wir für den nächsten Wurf, den nächsten Wettkampf und den nächsten Zug am Seil.",
        "heroImages": [image(143), image(268), image(272)], "teamImage": image(142),
        "trainingTitle": headings[6], "trainingText": headings[7],
    })
    save(OUTPUT, "activities", [{
        "title": card["title"], "description": card["description"], "order": i + 1,
        "image": image(137 if i == 0 else photos[i]["image"]["id"]), "url": card["link"]["url"],
        "label": card["button"].rstrip(" >").replace("Erfahren", "erfahren"),
    } for i, card in enumerate(cards)])
    save(OUTPUT, "gallery", {"title": "Impressionen", "images": gallery})
    save(OUTPUT, "impressum", {"title": posts[67]["post_title"], "slug": "impressum", "content": convert(legal)})
    save(STAGING, "media", [{"id": image(n), "alt": alt, "file": meta[n]["_wp_attached_file"]}
                            for n, alt in ALT.items()])
    print(f"Extracted {len(articles)} published posts, {len(cards)} activities and {len(gallery)} gallery items.")


if __name__ == "__main__":
    extract()
