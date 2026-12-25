#!/usr/bin/env python3
"""Build the website in docs/ from lessons/, course.txt, videos.json and site/.

  uvx --with markdown python build.py
"""
import html
import json
import re
import shutil
from pathlib import Path

import markdown

from diagrams import FOR_LESSON

HERE = Path(__file__).parent
OUT = HERE / "docs"
SITE = "https://kirbisity.github.io/ski-instruction/"
VIDEOS = json.loads((HERE / "videos.json").read_text())
MOMENT = re.compile(r"\[(\d+:\d\d)\]\(https://www\.youtube\.com/watch\?v=([\w-]{11})&t=(\d+)s\)")
TAG = r"[VDW]\d|\b[MI]\b"
FONTS = "https://fonts.googleapis.com/css2?family=Saira+Condensed:wght@700;800&family=Saira:wght@400;500;650&display=swap"

esc = html.escape


def course():
    units = []
    for row in (HERE / "course.txt").read_text().splitlines():
        if row.startswith("## "):
            name, goal = [p.strip() for p in row[3:].split("|")]
            units.append({"name": name, "goal": goal, "lessons": []})
        elif units and row.strip():
            units[-1]["lessons"] += row.split()
    return units


def inline(text):
    """Markdown to HTML, with any raw HTML shown as text."""
    return markdown.markdown(esc(text, quote=False), extensions=["tables", "sane_lists"], tab_length=2)


def link_tags(body, links):
    def one(match):
        parts = []
        for tag in re.findall(TAG, match.group(1)):
            if tag in links:
                parts.append(f'<a class="t v" href="{links[tag]}">{tag}</a>')
            elif tag in "MI":
                parts.append(f'<span class="t {tag.lower()}">{"unsourced" if tag == "I" else "by eye"}</span>')
        return "".join(parts) or match.group(0)
    return re.sub(r"\[((?:[VDW]\d|M|I)\b[^\]]*)\]", one, body)


def link_times(row, video):
    def one(match):
        h, m, s = (["0"] + match.group(0).split(":"))[-3:]
        seconds = int(h) * 3600 + int(m) * 60 + int(s)
        return f'<a href="https://www.youtube.com/watch?v={video}&amp;t={seconds}s">{match.group(0)}</a>'
    return re.sub(r"(?<![\w:/=])\d{1,2}:\d{2}(?::\d{2})?(?![\w:])", one, row)


def split_moments(text):
    """Take the table rows that point at a video moment out of the text."""
    moments, kept = [], []
    for row in text.splitlines():
        found = MOMENT.search(row)
        if row.startswith("|") and found:
            view, _, note = [c.strip() for c in row.strip().strip("|").split("|")]
            moments.append({"at": found[1], "video": found[2], "start": found[3], "view": view, "note": note})
        else:
            kept.append(row)
    text = re.sub(r"(?m)^\| View \| Video \| Look for \|\n\|[-:| ]+\|\s*$", "", "\n".join(kept))
    return text, moments


def read(path):
    head, *parts = re.split(r"(?m)^## ", path.read_text())
    title, _, intro = head.strip().partition("\n")
    warning = re.search(r"(?m)^\*\*Before you try it:?\*\*.*$", intro)
    links = {}
    for row in next(p for p in parts if p.startswith("Sources")).splitlines():
        found = re.search(r"\b([VDW]\d)\b.*?\((https?://[^)\s]+)\)", row)
        if found:
            links[found[1]] = esc(found[2])
    lesson = {"id": path.stem, "title": title.lstrip("# "), "moments": [], "parts": [],
              "warning": link_tags(inline(warning[0]), links) if warning else "",
              "summary": "", "intro": ""}
    if warning:
        intro = intro.replace(warning[0], "")
    lesson["intro"] = link_tags(inline(intro.strip()), links)
    lesson["summary"] = re.sub(r"\s*\[[^\]]*\]|[*_`]", "", intro.strip().split("\n\n")[0]).replace("\n", " ")
    for part in parts:
        name, _, text = part.partition("\n")
        text, moments = split_moments(text)
        lesson["moments"] += [m | {"note": link_tags(inline(m["note"])[3:-4], links), "view": inline(m["view"])[3:-4]} for m in moments]
        body = inline(text.strip())
        if name.startswith("Sources"):
            rows = []
            for row in body.split("\n"):
                video = re.search(r"watch\?v=([\w-]{11})", row)
                rows.append(link_times(row, video[1]) if video else row)
            body = "\n".join(rows)
        else:
            body = link_tags(body, links)
        body = label_cells(body)
        if body:
            lesson["parts"].append((name.strip(), body))
    return lesson


def label_cells(body):
    """Give each table cell its column name, so tables can stack on a phone."""
    def table(match):
        names = [esc(re.sub(r"<[^>]+>", "", n)) for n in re.findall(r"<th[^>]*>(.*?)</th>", match[0])]
        def row(r):
            left = iter(names)
            return re.sub(r"<td", lambda _: f'<td data-l="{next(left, "")}"', r[0])
        return '<div class="scroll">' + re.sub(r"<tr>.*?</tr>", row, match[0], flags=re.S).replace("<table>", '<table class="stack">') + "</div>"
    return re.sub(r"<table>.*?</table>", table, body, flags=re.S)


def page(title, summary, path, body, up="", script="", attributes=""):
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(summary)}">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(summary)}">
<link rel="canonical" href="{SITE}{path}">
<link rel="icon" href="{up}icon.svg">
<link rel="stylesheet" href="{FONTS}">
<link rel="stylesheet" href="{up}style.css">
</head><body{attributes}>
{body}
<footer><div class="in"><a href="{up or './'}">All lessons</a><a href="{up}about/">Safety, sources and credits</a></div></footer>
{f'<script src="{up}{script}"></script>' if script else ''}
</body></html>
"""


def watch(lesson):
    if not lesson["moments"]:
        return ""
    rows, playable = [], False
    for m in lesson["moments"]:
        video = VIDEOS[m["video"]]
        credit = f"{video['title']}, by {video['channel']}"
        data = "" if video.get("link_only") else f' data-video="{m["video"]}" data-start="{m["start"]}" data-credit="{esc(credit)}"'
        playable |= bool(data)
        rows.append(f'<li><a href="https://www.youtube.com/watch?v={m["video"]}&amp;t={m["start"]}s"{data}><time>{m["at"]}</time>'
                    f'<div><strong>{m["view"]}</strong><span>{plain_tags(m["note"])}</span><small>{esc(video["channel"])}</small></div></a></li>')
    button = "<button>Play the first moment</button>" if playable else "<span>These open on YouTube</span>"
    return f"""<div id="watch"><div id="player"><div class="frame">{button}</div><p>Videos play from YouTube once you press play. Pick any moment in the list.</p></div>
<ol id="moments">{''.join(rows)}</ol></div>"""


def plain_tags(note):
    """The moments are links themselves, so source tags inside them become nothing."""
    return re.sub(r'\s*<(a|span) class="t[^>]*>.*?</\1>', "", note)


def lesson_page(lesson, unit, number, before, after):
    drawings = "".join(f"<figure>{svg}<figcaption><strong>{t}</strong>{note}</figcaption></figure>" for svg, t, note in FOR_LESSON.get(lesson["id"], []))
    parts = "".join(f'<section class="part"><h2>{esc(name)}</h2><div>{body}</div></section>' for name, body in lesson["parts"])
    back = f'<a href="../{before["id"]}/">Back: {esc(before["title"])}</a>' if before else ""
    go = f'<a class="go" href="../{after["id"]}/">Next: {esc(after["title"])}</a>' if after else '<a class="go" href="../">Back to the run</a>'
    body = f"""<main id="lesson"><header><div class="in"><a href="../#unit-{number}">Unit {number}: {esc(unit['name'])}, lesson {unit['lessons'].index(lesson['id']) + 1} of {len(unit['lessons'])}</a>
<h1>{esc(lesson['title'])}</h1>{lesson['intro']}</div></header>
{f'<div class="warn"><div class="in">{lesson["warning"]}</div></div>' if lesson["warning"] else ''}
<div class="in">{f'<div id="draw">{drawings}</div>' if drawings else ''}{watch(lesson)}{parts}
<div class="next">{back}<button id="mark">Mark as done</button>{go}</div></div></main>"""
    body = re.sub(r'href="(?:[\w./-]*/)?([\w-]+)\.md"', r'href="../\1/"', body)   # links between lessons
    return page(f"{lesson['title']} | Ski technique course", lesson["summary"], f"{lesson['id']}/", body, "../", "lesson.js", f' data-id="{lesson["id"]}"')


def home(units, lessons):
    rows = "".join(
        f'<section class="unit" id="unit-{i}"><div><h2>{i}. {esc(u["name"])}</h2><p>{esc(u["goal"])}.</p></div><ol>'
        + "".join(f'<li data-id="{k}"><a href="{k}/">{esc(lessons[k]["title"])}</a></li>' for k in u["lessons"]) + "</ol></section>"
        for i, u in enumerate(units, 1))
    body = f"""<main id="home"><div id="hero"><div class="in"><h1>Ski technique course</h1><p>Nine units, from the first glide to the halfpipe. Pick a gate to start there, or ski them in order.</p></div><svg id="run" role="group" aria-label="The nine units as gates on a run"></svg></div>
<div class="in"><div id="tools"><input id="find" type="search" placeholder="Search lessons and faults" aria-label="Search lessons"><div id="bar"><span></span><i><b></b></i></div></div>
<p id="none" hidden>No lesson matches. Try one word, such as "edge" or "backseat".</p>{rows}
<div id="about"><h2>Before you use this</h2><p>These are study notes, written by an AI (Claude) from public ski videos. No ski instructor has reviewed them. Skiing can seriously injure you, so take the notes to a qualified instructor and stay on terrain you can already handle. <a href="about/">Safety, sources and credits</a></p></div></div></main>"""
    return page("Ski technique course", f"A free step-by-step ski course: {len(lessons)} lessons from the first glide to carving, moguls, powder and park, each with steps, faults and fixes, and exact video moments to watch.", "", body, script="home.js")


def about(lessons):
    channels = {}
    for lesson in lessons.values():
        for video in {*(m["video"] for m in lesson["moments"]), *re.findall(r"watch\?v=([\w-]{11})", dict(lesson["parts"])["Sources"])}:
            channels.setdefault(VIDEOS[video]["channel"], set()).add(video)
    credits = "".join(
        f"<li><strong>{esc(name)}</strong>: " + ", ".join(f'<a href="https://www.youtube.com/watch?v={v}">{esc(VIDEOS[v]["title"])}</a>' for v in sorted(videos, key=lambda v: VIDEOS[v]["title"])) + "</li>"
        for name, videos in sorted(channels.items(), key=lambda c: c[0].lower()))
    body = f"""<main id="lesson"><header><div class="in"><h1>Safety, sources and credits</h1></div></header><div class="in page">
<h2>Safety</h2><p>This course is not a substitute for lessons with a qualified instructor, and nobody with an instructor certificate has reviewed it. Skiing can cause serious injury or death. Learn each movement on easy terrain, wear a helmet, follow the resort's signs and closures, and leave jumps, rails, the halfpipe, steep slopes and deep snow until an instructor says you are ready. Have a certified ski shop mount bindings and set and test their release.</p>
<h2>How it was made</h2><p>Claude, an AI made by Anthropic, condensed each lesson from the captions and pictures of the videos listed below, in its own words. A second pass compared each lesson with its sources. Mistakes are still possible.</p>
<ul><li><span class="t v">V1</span> links to the video or document a claim comes from.</li><li><span class="t m">by eye</span> marks an angle or distance judged by looking at a video frame.</li><li><span class="t i">unsourced</span> marks general ski knowledge or an estimate that isn't tied to a source.</li></ul>
<h2>Privacy</h2><p>The site has no accounts, ads or tracking of its own. The lessons you mark as done are stored only in your browser. Fonts load from Google, and a video loads from YouTube only after you press play.</p>
<h2>Video credits</h2><p>All videos belong to their makers, who have no connection with this site and have not endorsed it. They play from the makers' own YouTube channels. If you made one and want it removed, open an issue on <a href="https://github.com/kirbisity/ski-instruction/issues">GitHub</a>.</p><ul>{credits}</ul></div></main>"""
    return page("Safety, sources and credits | Ski technique course", "How the ski technique course was made, how far to trust it, and the video makers it draws on.", "about/", body, "../")


def main():
    units = course()
    lessons = {p.stem: read(p) for p in sorted((HERE / "lessons").glob("*/*.md"))}
    order = [k for u in units for k in u["lessons"]]
    assert sorted(order) == sorted(lessons), set(order) ^ set(lessons)
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(HERE / "site", OUT)
    (OUT / ".nojekyll").touch()
    (OUT / "index.html").write_text(home(units, lessons))
    pages = {"about": about(lessons)}
    where = {k: (u, i) for i, u in enumerate(units, 1) for k in u["lessons"]}
    for n, k in enumerate(order):
        pages[k] = lesson_page(lessons[k], *where[k], lessons[order[n - 1]] if n else None, lessons[order[n + 1]] if n + 1 < len(order) else None)
    for name, text in pages.items():
        (OUT / name).mkdir()
        (OUT / name / "index.html").write_text(text)
    words = {k: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", " ".join([l["title"], l["intro"], *(b for _, b in l["parts"]), *(m["view"] + " " + m["note"] for m in l["moments"])]))).lower() for k, l in lessons.items()}
    (OUT / "search.json").write_text(json.dumps(words, ensure_ascii=False))
    (OUT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(f"<url><loc>{SITE}{k}</loc></url>" for k in ["", *(f"{p}/" for p in pages)]) + "</urlset>")
    print(len(lessons), "lessons,", sum(len(l["moments"]) for l in lessons.values()), "video moments")


if __name__ == "__main__":
    main()
