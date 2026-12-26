# Ski in 3D

A free ski course in English and Chinese: 75 short lessons, from the first glide to carving, moguls, powder and the park. In each one a 3D skier shows the move. You can turn the view, slow it down, and switch to the common mistake.

**Website:** https://kirbisity.github.io/ski-instruction/

## Before you use it

An AI (Claude) made this from public ski videos. No ski instructor has reviewed it. Skiing can cause serious injury or death, so learn with a qualified instructor and stay on slopes you can already handle.

The videos belong to their makers, who have no connection with this project. Each lesson names and links its videos.

## What's here

- `content/`: the words of each lesson, in English and Chinese.
- `course.yaml`: the units, the order of the lessons, and the words on the buttons.
- `terms.yaml`: Chinese ski terms with their sources. The site uses only the `confirmed` ones and leaves the rest in English.
- `src/`: the 3D skier (`skier.js`), the move for each lesson (`motions.js`), the workshop scenes (`gear.js`), the sky, snow, rock, spray and trees (`scene.js`), the sun glow and film look (`finish.js`) and the viewer (`stage.js`).
- `art/`: scripts that made the pictures in `site/scene/`: the sky with mountains (`panorama.py`) and the snowy firs (`trees.py` in Blender, then `firs.py`). `slim.py` makes the 3D models smaller; run it on any new model.
- `site/`: styles, page scripts, 3D models, and one picture per lesson.
- `notes/`: longer research notes behind the lessons. `[V1]` marks a claim from that numbered video, `[D1]` or `[W1]` a document or web page, `[M]` a value read by eye off a video frame, `[I]` general knowledge or an estimate.
- `docs/`: the finished website. Don't edit it by hand.

Build the pages, and the 3D viewer if you changed `src/`:

```bash
uvx --with pyyaml python build.py
```

```bash
npm install three@0.186 esbuild && sh build3d.sh
```

The 3D models were made for the author's own ski game. The sky photo (kloofendal_43d_clear_puresky), firs (fir_tree_01), snow (snow_02) and wood (brown_planks_03) are from [Poly Haven](https://polyhaven.com), CC0. The rock surface (Rock030) is from [ambientCG](https://ambientcg.com), CC0. The viewer uses [three.js](https://threejs.org) (MIT License).

Corrections are welcome, especially from instructors and from Chinese-speaking skiers: please open an issue.
