# Ski technique course

A free step-by-step ski course: 75 lessons in nine units, from the first glide to carving, moguls, powder and the park. Each lesson has steps, the timing of the movement, common faults with fixes, and exact moments to watch in public ski videos.

**Website:** https://kirbisity.github.io/ski-instruction/

## Before you use it

These are study notes written by an AI (Claude) from public videos. No ski instructor has reviewed them. Skiing can cause serious injury or death, so take the notes to a qualified instructor and stay on terrain you can already handle.

The videos belong to their makers, who have no connection with this project. Each lesson names and links its videos, and the website has a full credits page.

## What's here

- `lessons/`: the lessons, in Markdown. `[V1]` marks a claim from that numbered video, `[D1]` or `[W1]` from a document or web page, `[M]` a value read by eye off a video frame, and `[I]` general knowledge or an estimate with no source.
- `course.txt`: the units and the order of the lessons.
- `videos.json`: title and channel of each video.
- `diagrams.py`: draws the diagrams.
- `site/`: the website's styles and scripts.
- `docs/`: the finished website. Don't edit it by hand; build it again:

```bash
uvx --with markdown python build.py
```

Corrections are welcome, especially from instructors: please open an issue.
