#!/usr/bin/env python3
"""Build the website in docs/, in English and Chinese, from content/, course.yaml, videos.json and site/.

  uvx --with pyyaml python build.py
"""
import html
import json
import re
import shutil
from pathlib import Path

import yaml

HERE = Path(__file__).parent
OUT = HERE / "docs"
SITE = "https://kirbisity.github.io/ski-instruction/"
FONTS = "https://fonts.googleapis.com/css2?family=Saira+Condensed:wght@700;800&family=Saira:wght@400;500;650&display=swap"
VIDEOS = json.loads((HERE / "videos.json").read_text())
COURSE = yaml.safe_load((HERE / "course.yaml").read_text())
UNITS, WORDS = COURSE["units"], COURSE["words"]
LESSONS = {p.stem: yaml.safe_load(p.read_text()) for p in (HERE / "content").glob("*.yaml")}
ORDER = [k for u in UNITS for k in u["lessons"]]
UNIT_OF = {k: i for i, u in enumerate(UNITS) for k in u["lessons"]}


def tidy(value):
    return html.escape(str(value))


class Page:
    """One language's view of the site. `depth` is how many folders the page sits below its language's home."""

    def __init__(self, lang, path):
        self.lang, self.path = lang, path
        self.home = "../" if path else "./"
        self.root = ("../" if path else "") + ("../" if lang == "zh" else "")

    def say(self, text):
        """The words in this language. Anything not translated stays in English and is marked as English."""
        if self.lang == "en" or "zh" in text:
            return tidy(text[self.lang])
        return f'<span lang="en">{tidy(text["en"])}</span>'

    def plain(self, text):
        return tidy(text.get(self.lang, text["en"]))

    def w(self, key, **fill):
        return tidy(WORDS[key][self.lang]).format(**fill)

    def lesson_link(self, k):
        return f"{self.home}{k}/"

    def card(self, k):
        lesson = LESSONS[k]
        return (f'<li data-id="{k}"><a href="{self.lesson_link(k)}"><img src="{self.root}pictures/{k}.jpg" alt="" width="640" height="440" loading="lazy">'
                f'<strong>{self.say(lesson["title"])}</strong><span>{self.say(lesson["about"])}</span></a></li>')

    def write(self, title, summary, body, script="", attributes="", picture="carving"):
        other = "zh" if self.lang == "en" else "en"
        swap = f"{self.root}zh/{self.path}" if other == "zh" else f"{self.root}{self.path}"
        here = {"en": SITE + self.path, "zh": SITE + "zh/" + self.path}
        fonts = f'<link rel="stylesheet" href="{FONTS}" media="print" onload="this.media=\'all\'">' if self.lang == "en" else ""
        at = lambda name: ' aria-current="page"' if self.path == name else ""
        text = f"""<!DOCTYPE html>
<html lang="{'zh-CN' if self.lang == 'zh' else 'en'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{summary}">
<meta property="og:title" content="{title}"><meta property="og:description" content="{summary}"><meta property="og:image" content="{SITE}pictures/{picture}.jpg">
<link rel="canonical" href="{here[self.lang]}"><link rel="alternate" hreflang="en" href="{here['en']}"><link rel="alternate" hreflang="zh-CN" href="{here['zh']}">
<link rel="icon" href="{self.root}icon.svg">{fonts}
<link rel="stylesheet" href="{self.root}style.css">
</head><body{attributes}>
<nav id="top" aria-label="{self.w('menu')}"><div class="in"><a class="brand" href="{self.home}">{self.w('brand')}</a>
<a href="{self.home}#lessons">{self.w('lessons')}</a><a href="{self.home}fix/"{at('fix/')}>{self.w('fix')}</a>
<a id="lang" href="{swap or './'}" lang="{'zh-CN' if other == 'zh' else 'en'}">{'中文' if other == 'zh' else 'English'}</a></div></nav>
{body}
<footer><div class="in"><p>{self.w('caution')}</p><a href="{self.home}about/">{self.w('about')}</a></div></footer>
{script}
</body></html>
"""
        folder = OUT / ("zh" if self.lang == "zh" else "") / self.path
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(text)

    def stage(self, k, hero=False):
        return f'<div class="stage" data-stage="{k}" data-models="{self.root}models/"{" data-hero" if hero else ""}><img src="{self.root}pictures/{k}.jpg" alt=""></div>'

    def script(self, *names):
        return "".join(f'<script type="module" src="{self.root}{n}"></script>' for n in names)


def video_link(video, start=None):
    return f"https://www.youtube.com/watch?v={video}" + (f"&amp;t={start}s" if start else "")


def lesson_page(p, k):
    lesson, i = LESSONS[k], UNIT_OF[k]
    unit, n = UNITS[i], ORDER.index(k)
    strip = "".join(f'<a href="../{j}/"{" aria-current=page" if j == k else ""}>{p.say(LESSONS[j]["title"])}</a>' for j in unit["lessons"])
    before = f'<div class="warn"><strong>{p.w("before")}</strong> {p.say(lesson["before"])}</div>' if "before" in lesson else ""
    steps = "".join(f"<li>{p.say(s)}</li>" for s in lesson["steps"])
    mistakes = "".join(f'<li><p>{p.say(m["see"])}</p><p>{p.say(m["fix"])}</p></li>' for m in lesson["mistakes"])
    clips = ""
    for m in lesson["watch"]:
        video = VIDEOS[m["video"]]
        play = "" if video.get("link_only") else f' data-video="{m["video"]}" data-start="{m["start"]}"'
        clips += (f'<li><a href="{video_link(m["video"], m["start"])}"{play}><strong>{p.say(m["see"])}</strong>'
                  f'<small>{tidy(video["channel"])}, {m["start"] // 60}:{m["start"] % 60:02}</small></a></li>')
    sources = ""
    for tag, s in lesson["sources"].items():
        name, link = (f'{VIDEOS[s["video"]]["title"]}, {VIDEOS[s["video"]]["channel"]}', video_link(s["video"])) if "video" in s else (s["name"], tidy(s.get("url", "")))
        used = [str(j) for j, step in enumerate(lesson["steps"], 1) if tag in step.get("src", [])]
        label = f'<a href="{link}" lang="en">{tidy(name)}</a>' if link else tidy(name)
        sources += f'<li>{label}{" (" + p.w("used", steps=", ".join(used)) + ")" if used else ""}</li>'
    back = f'<a href="../{ORDER[n - 1]}/">{p.w("back")}: {p.say(LESSONS[ORDER[n - 1]]["title"])}</a>' if n else ""
    go = f'<a class="go" href="../{ORDER[n + 1]}/">{p.w("next")}: {p.say(LESSONS[ORDER[n + 1]]["title"])}</a>' if n + 1 < len(ORDER) else ""
    body = f"""<nav id="strip" aria-label="{p.w('unit', n=i + 1)}"><div class="in"><a class="unit-name" href="../#unit-{i + 1}">{i + 1}. {p.say(unit['name'])}</a>{strip}</div></nav>
<main class="in"><header><h1>{p.say(lesson['title'])}</h1><p>{p.say(lesson['about'])}</p></header>
<div id="learn"><div id="show">{p.stage(k)}</div>
<section id="steps">{before}<h2>{p.w('do')}</h2><ol>{steps}</ol><p class="feel"><strong>{p.w('feel')}</strong> {p.say(lesson['feel'])}</p></section></div>
<section id="mistakes"><h2>{p.w('mistakes')}</h2><ul>{mistakes}</ul></section>
<section id="watch"><h2>{p.w('watch')}</h2><div id="player" hidden></div><ul>{clips}</ul><p class="note">{p.w('youtube')}</p></section>
<div id="next">{back}<button id="mark" data-off="{p.w('mark')}" data-on="{p.w('marked')}">{p.w('mark')}</button>{go}</div>
<details><summary>{p.w('sources')}</summary><ul>{sources}</ul></details></main>"""
    p.write(f"{p.plain(lesson['title'])} | {p.w('brand')}", p.plain(lesson["about"]), body, p.script("stage.js", "lesson.js"), f' data-id="{k}"', k)


def home_page(p):
    units = "".join(f'<section class="unit" id="unit-{i}"><h2><b>{i}</b>{p.say(u["name"])}</h2><p>{p.say(u["goal"])}</p><ul class="cards">{"".join(map(p.card, u["lessons"]))}</ul></section>' for i, u in enumerate(UNITS, 1))
    jump = "".join(f'<a href="#unit-{i}"><b>{i}</b>{p.say(u["name"])}</a>' for i, u in enumerate(UNITS, 1))
    body = f"""<main><div id="hero">{p.stage('line-choice-vision', True)}<div class="in"><h1>{p.w('headline')}</h1><p>{p.w('intro', n=len(ORDER))}</p>
<p class="start"><a class="go" id="start" href="{ORDER[0]}/" data-on="{p.w('continue')}">{p.w('start')}</a><a href="fix/">{p.w('fix')}</a></p></div></div>
<div class="in" id="lessons"><div id="tools"><input id="find" type="search" placeholder="{p.w('search')}" aria-label="{p.w('search')}"><p id="count" data-text="{p.w('count')}"></p></div>
<nav id="jump" aria-label="{p.w('units')}">{jump}</nav><p id="none" hidden>{p.w('none')}</p>{units}</div></main>"""
    p.write(p.w("headline"), p.w("intro", n=len(ORDER)), body, p.script("stage.js", "home.js"))


def fix_page(p):
    groups = ""
    for i, u in enumerate(UNITS, 1):
        rows = "".join(f'<li><a href="../{k}/#mistakes"><strong>{p.say(m["see"])}</strong><span>{p.say(m["fix"])}</span><small>{p.say(LESSONS[k]["title"])}</small></a></li>' for k in u["lessons"] for m in LESSONS[k]["mistakes"])
        groups += f'<section class="unit"><h2><b>{i}</b>{p.say(u["name"])}</h2><ul class="faults">{rows}</ul></section>'
    body = f"""<main class="in"><header><h1>{p.w('fix')}</h1><p>{p.w('fix_intro')}</p></header>
<div id="tools"><input id="find" type="search" placeholder="{p.w('fix_search')}" aria-label="{p.w('fix_search')}"></div><p id="none" hidden>{p.w('none')}</p>{groups}</main>"""
    p.write(f"{p.w('fix')} | {p.w('brand')}", p.w("fix_intro"), body, p.script("home.js"))


def about_page(p):
    channels = {}
    for lesson in LESSONS.values():
        for video in [m["video"] for m in lesson["watch"]] + [s["video"] for s in lesson["sources"].values() if "video" in s]:
            channels.setdefault(VIDEOS[video]["channel"], set()).add(video)
    title = lambda v: VIDEOS[v]["title"]
    credits = "".join(f"<li><strong>{tidy(name)}</strong>: " + ", ".join(f'<a href="{video_link(v)}">{tidy(title(v))}</a>' for v in sorted(videos, key=title)) + "</li>" for name, videos in sorted(channels.items(), key=lambda c: c[0].lower()))
    parts = "".join(f"<h2>{p.say(part['name'])}</h2>" + "".join(f"<p>{p.say(t)}</p>" for t in part["text"]) for part in COURSE["about"])
    body = f'<main class="in page"><header><h1>{p.w("about")}</h1></header>{parts}<p><a href="https://github.com/kirbisity/ski-instruction/issues">GitHub</a></p><h2>{p.w("credits")}</h2><ul lang="en">{credits}</ul></main>'
    p.write(f"{p.w('about')} | {p.w('brand')}", p.w("caution"), body)


def search_words(lang):
    """Chinese pages can be searched in both languages."""
    def every(node):
        if isinstance(node, dict) and "en" in node:
            return [node["en"], node.get("zh", "")] if lang == "zh" else [node["en"]]
        if isinstance(node, (dict, list)):
            return [t for child in (node.values() if isinstance(node, dict) else node) for t in every(child)]
        return []
    return {k: re.sub(r"\s+", " ", " ".join(every({x: v for x, v in lesson.items() if x != "sources"}))).lower() for k, lesson in LESSONS.items()}


def main():
    assert sorted(ORDER) == sorted(LESSONS), set(ORDER) ^ set(LESSONS)
    missing = [k for k in ORDER if not (HERE / "site/pictures" / f"{k}.jpg").exists()]
    assert not missing, f"no picture for {missing}"
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(HERE / "site", OUT)
    (OUT / ".nojekyll").touch()
    for lang in ["en", "zh"]:
        home_page(Page(lang, ""))
        fix_page(Page(lang, "fix/"))
        about_page(Page(lang, "about/"))
        for k in ORDER:
            lesson_page(Page(lang, f"{k}/"), k)
        (OUT / ("zh" if lang == "zh" else "") / "search.json").write_text(json.dumps(search_words(lang), ensure_ascii=False))
    paths = ["", "fix/", "about/", *(f"{k}/" for k in ORDER)]
    urls = "".join(f"<url><loc>{SITE}{lang}{x}</loc></url>" for lang in ["", "zh/"] for x in paths)
    (OUT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>')
    print(len(ORDER), "lessons in 2 languages,", sum(len(x["watch"]) for x in LESSONS.values()), "clips,", sum("before" in x for x in LESSONS.values()), "safety notes")


if __name__ == "__main__":
    main()
