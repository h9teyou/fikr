# Fikr — a quiet canvas for mathematics

* **Author:** Fikr contributors
* **Date:** 2026-12-02
* **Status:** concept brief, approved for drafting

## Overview

Fikr is a desktop writing surface for mathematics teachers and students. A person opens the app, picks a board, and writes on a very large notebook-like canvas. The product is judged on two things: how little stands between opening the app and writing, and how good the handwriting feels. Everything else supports those two.

The interface has two appearances: warm paper with blue grid squares and dark ink, and a deep slate canvas with a muted blue grid and light ink. Ink colors are stored as roles, not fixed hex values, so a board written in the light theme stays readable in the dark theme.

The product is a Windows 10/11 desktop application built with Electron, React, TypeScript and a custom Canvas 2D engine. The same renderer can run in a browser for development and for a public demo. A macOS build is a packaging target, not a separate codebase.

## Problem

Teachers who explain mathematics on a computer have three bad options:

1. A slide editor, where handwriting is an afterthought and formulas are typed into boxes.
2. A general whiteboard, where the toolbars, templates and account screens add friction before the first stroke.
3. A document camera pointed at paper, where nothing is saved, searchable or reusable.

Existing whiteboards also treat a graph as a screenshot. A teacher who wants to change `sin(x)` to `2sin(x)` has to leave the board, rebuild the graph elsewhere and paste an image.

Fikr keeps writing, graphing and saving on one surface. The app does not ask for an account and does not require a network connection after installation.

## Target users

* A mathematics teacher preparing a lesson on a laptop or a pen-enabled Windows tablet.
* A tutor explaining a problem over a video call.
* A student keeping a semester of worked problems in one place.
* A person who wants to sketch with a webcam because they do not own a drawing tablet.

## Core experience

1. **Boards screen.** A searchable grid of boards with live thumbnails. One primary action: **New board**. Rename, duplicate, export and delete are available from the card menu.
2. **Editor.** A full-window infinite canvas with a blue notebook grid, a narrow tool rail, a top bar with title and save state, a contextual style bar and a zoom pill.
3. **Write.** Pen with pressure, highlighter, eraser, text, line, arrow, rectangle and ellipse. Hold Shift while writing to get a straight stroke; Shift also constrains angles and squares. Alt draws shapes from the center.
4. **Graph.** Insert a graph card, edit expressions in a small panel, pan and zoom inside the card. Functions are parsed locally, so changing an expression is instant and works offline.
5. **Hand control.** Turn on the webcam, point with the index finger to draw, pinch to pause, and make a fist to erase. The camera feed and hand skeleton stay in a small panel; no video is stored or sent anywhere.
6. **Save.** The board saves itself. Ctrl+S forces a save. Export PNG writes a clean image of the board.

## Goals

* Open a board and start writing in under three seconds on a normal laptop.
* Keep the toolbar to one vertical rail and one contextual style bar.
* Make the grid, theme and ink readable in both appearances.
* Provide the shortcuts people already know from Figma, Excalidraw, OneNote, PowerPoint and Desmos where they do not conflict.
* Support mouse, pen and touch through Pointer Events.
* Work offline. The only network use is the one-time model download during development or installation.
* Keep board data in plain JSON that a user can back up.

## Non-goals for the first release

* Real-time collaboration and accounts.
* Cloud sync.
* LaTeX formula editing. Formulas are handwritten in this release.
* Vector PDF export.
* Animation, audio recording or lesson playback.
* Mobile applications.
* Plugin marketplace.

## Key decisions

### Electron, React, TypeScript and Canvas 2D

A browser-based renderer gives one codebase for Windows and macOS, a fast iteration loop and a public demo. Canvas 2D is enough for strokes, shapes, images and graphs, and it keeps full control over pressure, grid rendering and export. WebGL and a scene-graph library would add complexity before the product has proven that it needs them.

The trade-off is installer size and memory use compared with a native app. Electron is accepted because the target users care about the writing surface, not the runtime.

### Custom Canvas engine instead of a whiteboard library

Whiteboard libraries bring their own document model, styling, UI assumptions and export pipeline. Fikr needs a math-first graph object, theme-role ink colors and a notebook grid that stays crisp at every zoom. A small engine with explicit element types is easier to test and to keep minimal than bending a general library.

### Custom expression parser instead of a math library

The graph needs a small, predictable subset of notation: arithmetic, powers, parentheses, the usual functions, `pi`, `e` and implicit multiplication such as `2x` and `(x+1)(x-1)`. A recursive-descent parser of roughly 250 lines covers this, gives clear error positions, has no runtime dependency and is easy to test. A full CAS is out of scope.

### In-app hand tracking instead of launching CompAir

CompAir is a Python program that moves the operating-system cursor with MediaPipe. Fikr needs gestures that act on its own canvas, with no OS-level pointer takeover, no Python runtime and no risk of the hand moving the user's real mouse. Fikr uses the same MediaPipe hand landmarks and ports the useful gesture logic into the renderer. CompAir is credited as the inspiration and reference.

### Theme-role ink colors

Each palette entry is a role such as `ink`, `blue` or `red`. The renderer resolves the role against the active theme. A board written with black ink in the light theme uses near-white ink in the dark theme. This prevents the common failure where switching to dark mode turns handwriting invisible.

### Local JSON files, one file per board

Boards live in the Electron `userData` directory. Each board is one JSON file containing elements, view, title, grid preference and a small JPEG thumbnail. The listing reads the files directly. This is simple to back up, simple to debug and avoids a database dependency. Very large boards are a known scaling limit; the first release targets lesson-sized boards.

### English and Russian interface

The interface ships in English and Russian. It follows the system language on first launch and stores the choice in settings. Copy is centralized so a third language can be added without touching components.

## Interaction rules

* Wheel pans vertically, Shift+wheel pans horizontally, Ctrl+wheel zooms around the pointer. This is the explicit zoom gesture requested for Fikr; it also matches trackpad pinch, which Chromium reports as Ctrl+wheel.
* Space+drag, middle-drag and the Hand tool pan the canvas.
* Shift while writing with the pen produces a straight stroke from the press point; holding Shift after the stroke starts snaps it to 45° increments.
* Shift constrains a line or arrow to 0°, 45° or 90°; Shift makes rectangles and ellipses square and circles.
* Alt draws a shape outward from its center.
* Every pointer action has a keyboard path for the parts that can be expressed with keys: tools, selection, nudge, duplicate, delete, zoom, fit and save.
* Escape cancels the current draft, closes a popover or clears the selection, in that order.

## Hand gestures

| Hand | Meaning |
| --- | --- |
| Index finger extended, thumb away | Draw with the current pen color and width |
| Index finger extended, thumb and index pinched | Move the pointer without drawing |
| Closed fist | Erase whole strokes under the pointer |
| Open palm or two fingers | Pause; the pointer stays visible but inactive |
| No hand for 0.6 s | End the current stroke and hide the pointer |

Drawing starts only after the pointing pose is stable for about 120 ms, so a hand entering the frame does not leave a stray mark. The pointer is smoothed with a One Euro filter. The camera frame is mirrored and mapped from a central working zone to the canvas.

## Success measures

* A new user can create a board, write a sentence, insert a graph, change the expression and find the saved board again without reading documentation.
* A 30-minute lesson board (roughly 300 strokes) pans and draws at 60 fps on integrated graphics.
* Switching themes never makes existing ink unreadable.
* Every dialog can be closed with Escape and every control has a visible focus ring.
* The app starts and writes with no network connection.

## Risks

* **Canvas performance on long boards.** Mitigation: redraw on demand, simplify distant points, cap history snapshots and test with a synthetic 300-stroke board.
* **Hand tracking feels unstable.** Mitigation: pose hysteresis, a stability delay, One Euro smoothing, a visible state label, a camera preview and an off switch that is always in reach.
* **Graph parser edge cases.** Mitigation: unit tests for precedence, implicit multiplication, errors and domain gaps; never evaluate arbitrary JavaScript.
* **Electron packaging and code signing.** The first release is unsigned, which produces a Windows SmartScreen warning. The README states this plainly.
* **Scope creep.** The first release excludes collaboration, accounts, LaTeX and PDF export. Those are listed as later work.

## Alternatives weighed

* **Tauri** — smaller binaries, but WebView2 behavior differs across Windows versions and the Rust toolchain adds friction for contributors. Electron gives one Chromium.
* **Native WinUI / WPF** — best Windows integration, but the macOS path becomes a rewrite and the Canvas text and gesture ecosystem is smaller.
* **Excalidraw / tldraw** — fast to start, but the document model, UI and export path would be bent around math graphs and theme-role ink.
* **Desmos API embed** — good graphs, but requires a key, an iframe, a network connection and cannot render into the board export cleanly.
* **MathLive / KaTeX for formulas** — useful later; handwriting is the primary input for this audience and formula editing would add a second input model.
* **Bundling CompAir as a sidecar** — would drag in Python, control the OS cursor and conflict with the app's own pointer. The gesture model is ported instead.
* **SQLite or IndexedDB** — unnecessary for lesson-sized boards and harder for a user to back up by hand.
