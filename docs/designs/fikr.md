# Fikr — design notes

* **Author:** Fikr contributors
* **Date:** 2026-12-02
* **Predecessor:** [concepts-brief.md](./concepts-brief.md)
* **Status:** approved for implementation

## 1. The problem

A mathematics teacher needs a writing surface that feels like paper, a graph that behaves like a graph, and a file that opens next week. Existing tools split those needs across a slide deck, a whiteboard, a graphing site and a folder of screenshots. Fikr combines them without turning the editor into a dashboard.

The first release is a Windows desktop app. It also has to run as a browser page for development, screenshots and a public demo.

## 2. Goals and non-goals

**Goals**

* One rail of tools, one contextual style bar, one canvas.
* Pen, highlighter, eraser, text, line, arrow, rectangle, ellipse, image and graph.
* Infinite canvas with a notebook grid, Ctrl+wheel zoom and Space+drag pan.
* A Desmos-like graph card that evaluates expressions locally.
* Webcam hand control: index draws, pinch pauses, fist erases.
* Two appearances with theme-role ink.
* Autosave, board thumbnails, PNG export and a searchable board list.
* English and Russian UI.
* Keyboard and screen-reader basics: names, focus rings, Escape, dialogs, reduced motion.

**Non-goals**

* Accounts, sync and collaboration.
* LaTeX, PDF, audio and lesson recording.
* Rotation, grouping, boolean shape operations, components.
* Mobile layouts below 720 px wide. The editor is desktop-first; the board list still reflows.

## 3. Product surfaces

### 3.1 Boards screen

```
┌──────────────────────────────────────────────────────────────┐
│  ▣ Fikr                               [search]  [☾]  [⚙]    │
│                                                              │
│  Boards                                    [+ New board]     │
│  A quiet place for thinking and teaching.                    │
│                                                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐      │
│  │ preview  │  │ preview  │  │ preview  │  │ preview  │      │
│  │          │  │          │  │          │  │          │      │
│  ├──────────┤  ├──────────┤  ├──────────┤  ├──────────┤      │
│  │ Title    │  │ Title    │  │ Title    │  │ Title    │      │
│  │ Edited…  │  │ Edited…  │  │ Edited…  │  │ Edited…  │      │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘      │
└──────────────────────────────────────────────────────────────┘
```

* Search filters by title, case-insensitively, and shows a filtered empty state with a clear action.
* New board creates a board with a generated name ("Untitled board" / "Новая доска") and opens it.
* Card menu: Rename, Duplicate, Export PNG, Delete. Delete is undoable from a toast; the board snapshot is restored if the user presses Undo.
* First launch seeds one "Welcome" board with a short sample, so the grid and the editor are not empty.

### 3.2 Editor

```
┌──────────────────────────────────────────────────────────────────────┐
│ ←  Untitled board           Saved ✓   ↶ ↷    ☾  ✋  ?  ⋯   [_ □ ×] │
│                                                                      │
│  ┌──┐                                              ┌───────────────┐ │
│  │V │                                              │ Graph         │ │
│  ├──┤                                              │ [sin(x)   ]   │ │
│  │P │                                              │ [2cos(x)  ]   │ │
│  │M │            notebook canvas                   │ + Expression  │ │
│  │E │                                              └───────────────┘ │
│  ├──┤                                                                │
│  │T │                                                                │
│  │L │                                                                │
│  │A │                                                                │
│  │▭ │                                                                │
│  │◯ │                                                                │
│  ├──┤                                                                │
│  │G │                                                                │
│  │🖼│                                                                │
│  └──┘                                                                │
│                                                                      │
│              ┌──────────────────────────────┐        ┌─────────────┐ │
│              │ ● ● ● ● ● ● ● ● │ · · · │ ▢ │        │ − 100% + ⤢ │ │
│              └──────────────────────────────┘        └─────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

The canvas fills the window. Chrome floats above it. The tool rail is inset 16 px from the leading edge and vertically centered. The style bar is centered at the bottom and only appears for tools that use it. The zoom pill sits at the trailing bottom corner. The graph panel docks at the trailing edge when a graph is selected.

### 3.3 Graph card

A graph is a canvas element, not an HTML overlay. It draws its own surface, header, axes and curves, which keeps it crisp at any zoom and lets PNG export include it. The expression editor is an HTML panel outside the canvas.

Card interactions with the Select tool:

* Drag the header to move the card.
* Drag inside the plot to pan the graph's own coordinate window.
* Wheel inside the plot zooms the graph; Ctrl+wheel keeps the global canvas zoom behavior.
* Drag a corner handle to resize the card.
* Double-click the card to open the expression panel.

The graph header is 34 world units tall. The card has a 1 px border and a soft shadow in screen space.

### 3.4 Hand control panel

A non-modal docked panel (360 px) on the trailing edge. It contains:

* Camera picker, start/stop button and a mirrored 4:3 preview with a hand skeleton overlay.
* Status: "Point to draw", "Pinched — paused", "Fist — erasing", "No hand".
* Three gesture rows with an icon, name and one-line instruction.
* Smoothing and working-zone sliders in a collapsed "Details" section.
* A privacy line: "Frames stay on this device."

The panel is not a dialog: the user must be able to watch the canvas while moving their hand. It has a close button and stops the camera tracks on close. `aria-live` announces a changed gesture only when it changes, not every frame.

## 4. Architecture

```
┌──────────── Electron main ─────────────┐
│ window, title bar overlay, permissions  │
│ board files, image dialog, PNG export   │
└──────────────────┬──────────────────────┘
                   │ contextBridge (window.fikr)
┌──────────────────▼──────────────────────┐
│ Renderer (React + TypeScript)           │
│                                         │
│ App ── route: home | editor              │
│  │                                      │
│  ├─ Home (board list, search, menus)    │
│  ├─ Editor (state, history, hotkeys)    │
│  │   ├─ TopBar / ToolRail / StyleBar     │
│  │   ├─ CanvasView ── CanvasEngine       │
│  │   │   ├─ renderer (grid, elements)    │
│  │   │   ├─ pointer tools                │
│  │   │   └─ gesture bridge               │
│  │   ├─ GraphPanel                       │
│  │   └─ GesturePanel ── MediaPipe        │
│  └─ Settings / Shortcuts dialogs         │
└─────────────────────────────────────────┘
```

### 4.1 Data model

```ts
type Theme = 'light' | 'dark'
type GridStyle = 'grid' | 'dots' | 'plain'
type Ink = 'ink' | 'blue' | 'red' | 'green' | 'orange' | 'purple' | 'pink' | 'teal'
type Point = [x: number, y: number, pressure: number]

type StrokeElement = {
  id: string
  type: 'stroke'
  points: Point[]
  color: Ink
  width: number
  tool: 'pen' | 'highlighter'
  straight?: boolean
}

type ShapeElement = {
  id: string
  type: 'shape'
  shape: 'line' | 'arrow' | 'rect' | 'ellipse'
  x: number; y: number; w: number; h: number
  color: Ink
  width: number
  fill: boolean
}

type TextElement = {
  id: string
  type: 'text'
  x: number; y: number
  text: string
  color: Ink
  size: number
}

type ImageElement = {
  id: string
  type: 'image'
  x: number; y: number; w: number; h: number
  src: string
  name?: string
}

type GraphExpression = {
  id: string
  input: string
  color: Ink
  visible: boolean
  width: number
}

type GraphElement = {
  id: string
  type: 'graph'
  x: number; y: number; w: number; h: number
  expressions: GraphExpression[]
  view: { xMin: number; xMax: number; yMin: number; yMax: number }
}

type Element = StrokeElement | ShapeElement | TextElement | ImageElement | GraphElement

type Board = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  elements: Element[]
  view: { x: number; y: number; zoom: number }
  grid: GridStyle
  thumb?: string
  version: 1
}
```

World coordinates are CSS pixels at 100 % zoom. A point on screen maps to `(screen - view.offset) / zoom`. The renderer applies DPR scaling separately.

### 4.2 State and history

`Editor` owns the board, tool, style, selection and panel state. Any change that affects elements goes through `commit(nextElements)`, which pushes the previous element array onto an undo stack (max 80 entries) and clears redo. Draft strokes and live pans stay local to `CanvasView` so React does not reconcile on every pointer move.

History is snapshot-based. This is acceptable because a lesson board is small enough to clone in a few milliseconds. Selection, view and tool are not part of history; undo restores content only.

Saving is a 700 ms debounced IPC call. A serialized save queue prevents an older save from overwriting a newer one. Save status is `saving`, `saved` or `error` and is shown as text, not color alone.

### 4.3 Rendering

`renderScene(ctx, scene)` is shared by the live canvas, thumbnails and PNG export. It takes a viewport, theme, grid style and elements.

* Clear with the theme canvas color.
* Draw the grid in screen space. Minor spacing is `28 * zoom`; when it drops below 12 px, draw only major lines. Major lines every five squares. Dots use the same intersection lattice at 1.2 px.
* Draw elements in array order. Images and graphs first? No: z-order is array order and the user can bring forward/back with `]` / `[` plus Alt? Keep insertion order and add "Bring to front" / "Send to back" in the selection context menu. Minimal: Ctrl+] / Ctrl+[.
* Strokes use `perfect-freehand` to build a filled outline from pressure points. Highlighter uses alpha and a wider nib. Straight pen strokes use a round-capped line.
* Shapes use paths with a screen-space `lineWidth` clamped to at least 1 px.
* Images draw from a shared `HTMLImageElement` cache. If the image is not loaded yet, draw a soft placeholder.
* Graph cards draw their surface, header, grid, axes, labels and sampled curves. Sampling uses one sample per 1.5 CSS px of plot width, breaking the path when a value is non-finite or jumps more than twice the plot height.
* Text draws with Inter at `size * zoom`. Multi-line text is split on `\n`; line height 1.25.

The live canvas redraws on demand through a single `requestAnimationFrame` dirty flag. A `ResizeObserver` updates the backing store with `devicePixelRatio`.

### 4.4 Tools

| Tool | Pointer down | Drag | Pointer up |
| --- | --- | --- | --- |
| Select | hit test; start move or marquee | move selection or marquee | commit move |
| Hand | start pan | pan | end pan |
| Pen | start draft | add points; Shift snaps to a straight line | commit stroke |
| Highlighter | start draft | add points | commit stroke |
| Eraser | erase under pointer | erase | commit if any |
| Text | create text and open editor | — | — |
| Shape | start draft | update end point; Shift/Alt constraints | commit shape |
| Graph | insert a graph card at the click point | — | open panel |
| Image | open the image dialog | — | insert image |

Selection:

* Click selects the topmost element whose hit area contains the point.
* Shift+click toggles membership.
* Drag on empty canvas draws a marquee and selects intersecting elements.
* Single selection shows a 1 px accent box and eight square handles. Dragging a handle scales geometry into the new box. Multi-selection shows a box without handles.
* Arrow keys nudge by 1 screen px / zoom; Shift+arrow 10 px. Ctrl+D duplicates. Delete removes. Ctrl+C / Ctrl+V copies elements with a 24 px offset. Alt+[ / Alt+] send backward / forward.
* Double-click a text element edits it; double-click a graph opens its panel; double-click an image opens the file? No, image does nothing.

Text editing uses a transparent `<textarea>` positioned over the canvas. The overlay uses the same font, size and color, so the commit does not jump. Escape cancels; Ctrl+Enter or blur commits.

### 4.5 Navigation and shortcuts

Tools: `V` select, `H` hand, `P` pen, `M` highlighter, `E` eraser, `T` text, `L` line, `A` arrow, `R` rectangle, `O` ellipse, `G` graph, `I` image.

Canvas: wheel pans, Shift+wheel pans horizontally, Ctrl+wheel zooms at the pointer, Space+drag pans, middle-drag pans, Ctrl+0 resets to 100 %, Shift+1 fits content, Ctrl+= / Ctrl+- zoom.

Edit: Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo, Ctrl+S save, Ctrl+A select all, Delete/Backspace delete, Ctrl+D duplicate, Ctrl+C/V copy/paste, arrow nudge, Escape cancel/deselect, `[` / `]` change brush size.

Files: Ctrl+N new board, Ctrl+O boards screen, Ctrl+Shift+E export PNG, `?` or Ctrl+/ shortcuts.

Hand control: Ctrl+Shift+H toggles the panel. The panel itself has a visible switch.

Shortcuts are ignored while a text field, textarea or the text editor has focus, except Escape and the platform save shortcut.

### 4.6 Graph parser and plotter

Recursive descent with this grammar:

```
expression := term (('+' | '-') term)*
term       := unary (('*' | '/') unary | implicit unary)*
unary      := ('+' | '-') unary | power
power      := primary ('^' unary)?
primary    := number | constant | call | variable | '(' expression ')'
call       := name '(' expression (',' expression)* ')'
```

Implicit multiplication is inserted when a primary-ending token is followed by a number, name or `(`. Constants: `pi`, `π`, `e`, `tau`. Variable: `x`. Functions: trigonometric, hyperbolic, inverse, `ln`, `log`, `log10`, `log2`, `sqrt`, `abs`, `exp`, `floor`, `ceil`, `round`, `sign`, `min`, `max`, `atan2`.

The parser returns a compiled `(x: number) => number` or a typed error with a position. It never uses `eval` or `Function`.

Plot ranges use a "nice" step: choose 1, 2 or 5 times a power of ten so a major grid line falls every 64–110 px. Minor lines are a fifth of that. Axis labels use `Intl.NumberFormat` with at most three significant decimals.

### 4.7 Hand control

`GesturePanel` owns the camera and `@mediapipe/tasks-vision` `HandLandmarker`. It emits normalized hand observations through a small event bus. `CanvasView` subscribes and converts them to canvas actions.

Pose classification follows the CompAir approach:

* `reach = distance(wrist, tip) / distance(wrist, mcp)`; a finger is extended at `reach > 1.35`.
* `pinch = distance(thumb tip, index tip) / palm length`; pinch is below 0.32 and releases above 0.45 (hysteresis).
* Pose: four folded = fist; index only = point; index + middle = two; three or more extended = palm.

State machine:

```
IDLE ──point stable 120ms──▶ DRAW ──pinch/fist/lost──▶ IDLE
IDLE ──fist──▶ ERASE ──fist ends──▶ IDLE
IDLE ──pinch──▶ PAUSED (pointer visible, no marks)
```

The hand point is mirrored on X, mapped from the central 84 % × 76 % of the frame to the canvas, clamped to the viewport and smoothed with a One Euro filter (`minCutoff 1.2`, `beta 0.35`). The pointer is drawn as a 28 px ring with a small dot; its color and ring style show the state. Erasing repeats at most every 45 ms.

The feature is off by default. Starting the camera requires a click. Closing the panel stops every track, disposes the landmarker and ends any draft stroke.

### 4.8 Persistence and IPC

The preload exposes a typed `window.fikr` object:

```ts
type FikrBridge = {
  platform: 'win32' | 'darwin' | 'linux' | 'web'
  listBoards(): Promise<Board[]>
  saveBoard(board: Board): Promise<Board>
  deleteBoard(id: string): Promise<void>
  duplicateBoard(id: string): Promise<Board>
  openImage(): Promise<{ dataUrl: string; name: string } | null>
  savePng(dataUrl: string, suggestedName: string): Promise<boolean>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<void>
  setTitleBarTheme(theme: Theme): void
}
```

Main process:

* `boards/` directory in `app.getPath('userData')`, one `<uuid>.json` per board.
* Atomic writes: write to `<id>.tmp`, then rename.
* Reject malformed JSON without deleting the file; return a list that skips it and logs the path.
* Image open uses `dialog.showOpenDialog` with PNG/JPEG/WebP/GIF filters, reads the file and returns a data URL. Limit 25 MB.
* PNG export uses `dialog.showSaveDialog` and `fs.writeFile` after stripping the data URL prefix.
* Title bar overlay color updates on theme change.
* `session.setPermissionRequestHandler` allows only `media` from the app origin.
* Window: 1360×900, min 960×640, hidden title bar with native window controls, background matching the last theme.

Browser fallback: a `WebBridge` stores boards in `localStorage`, uses an `<input type=file>` for images and downloads PNG with an `<a download>`. It is used by `npm run dev:web`, screenshots and tests.

### 4.9 Design tokens

One neutral ramp, one blue accent, one red danger and the eight ink roles. Semantic tokens are the only values components use.

Light:

* `--bg-app #F5F4EF`, `--bg-canvas #FCFBF7`, `--surface #FFFFFF`, `--surface-raised #FFFFFF`
* `--text #1D222B`, `--text-secondary #596170`, `--text-tertiary #808897`
* `--border #E4E1D8`, `--border-strong #D2CEC2`
* `--accent #2458D8`, `--accent-hover #1D49BA`, `--accent-soft #E8EEFC`, `--on-accent #FFFFFF`
* `--grid-minor #DFE8F5`, `--grid-major #CBD9ED`
* `--danger #B93A36`, `--danger-soft #FBEAE8`
* `--shadow` layered: `0 1px 2px rgb(29 34 43 / .06), 0 8px 24px rgb(29 34 43 / .08)`

Dark:

* `--bg-app #0D1016`, `--bg-canvas #11151C`, `--surface #171C24`, `--surface-raised #1C222C`
* `--text #E8ECF3`, `--text-secondary #A6AFBE`, `--text-tertiary #798495`
* `--border #262D38`, `--border-strong #36404E`
* `--accent #7DA2FF`, `--accent-hover #9BB8FF`, `--accent-soft #1C2A48`, `--on-accent #0B1220`
* `--grid-minor #1C2634`, `--grid-major #263447`
* `--danger #FF8580`, `--danger-soft #3A1E1E`
* Shadows: `0 1px 2px rgb(0 0 0 / .35), 0 12px 32px rgb(0 0 0 / .45)`

Filled primary buttons use `--accent-solid` (`#2458D8` light, `#3E6FE8` dark) with white text, because the light accent token is tuned for text and icons on surfaces. The two roles are separate tokens.

Typography: Inter Variable, bundled. Roles: display 32/1.15/650, title 22/1.25/620, heading 16/1.3/600, body 14/1.5/400, label 13/1.35/550, caption 12/1.4/450. All sizes in `rem`. Headings above 24 px use `-0.015em` tracking. Numbers that change (zoom, timer) use `font-variant-numeric: tabular-nums`.

Radii: 8 px small controls, 10 px buttons, 12 px inputs, 14 px floating bars, 16 px cards, 20 px dialogs. Borders are 1 px. Shadows are reserved for floating chrome; in-canvas cards use one border and one soft shadow.

Motion: 150 ms for hover/press, 220 ms for popovers, 320 ms for panels. Ease `cubic-bezier(0.2, 0, 0, 1)`. Press scale 0.96. Reduced motion removes transforms and entrances.

### 4.10 Accessibility

* Every icon button has an `aria-label` that names the action, and `aria-pressed` where it is a toggle.
* The tool rail is a `role="toolbar"` with `aria-orientation="vertical"`; buttons are native `<button>` and stay in the tab order.
* Canvas has `tabindex=0` and an `aria-label`; it is not a replacement for accessible names on controls.
* Dialogs use native `<dialog>` with `showModal()`, which traps focus and supports Escape. Focus returns to the trigger.
* Menus use a button plus a `role="menu"` list with arrow-key navigation, Escape and click-outside.
* Focus ring: 2 px `--focus` with 2 px offset; never removed.
* Save status, toast text and gesture state use `role="status"` / `aria-live="polite"`, mounted before updates.
* Contrast is measured for every text and UI pair. No meaning relies on color alone: selected tools have a background and an icon, errors have text, save state has words.
* `prefers-reduced-motion` disables transitions and scale.
* Delete is undoable via toast, so it does not need a blocking confirmation.
* Keyboard path exists for tool selection, selection movement, duplication, deletion, zoom, fit, save, dialogs and board navigation. Pointer-only freehand drawing is inherent to the product; the app does not claim full keyboard drawing.

### 4.11 Performance

* Redraw only when dirty, coalesced in one rAF.
* Decimate stroke points closer than 0.35 screen px during rendering.
* Limit a single stroke to 4,000 points and history to 80 snapshots.
* Keep image data out of React state updates during pan; elements are stable references.
* Generate thumbnails at most once per 1.5 s after the last edit.
* Test with a 300-stroke synthetic board.

### 4.12 Packaging

`electron-builder` targets:

* Windows: NSIS installer and portable EXE, x64, unsigned for the first release.
* macOS: DMG, unsigned, universal build when run on macOS.
* App ID `app.fikr.desktop`, product `Fikr`.
* Icon generated from `build/icon.svg` into `build/icon.ico` and `build/icon.png`.
* `asar: true`; media pipe WASM and the hand model are unpacked from asar because the WASM loader fetches them as files.
* The hand model is downloaded by `scripts/prepare-assets.mjs` during `postinstall` and is not committed to git.

### 4.13 Testing

* Vitest: parser precedence, functions, implicit multiplication, errors, sampling discontinuities, hit testing, geometry scaling, gesture classification and the One Euro filter.
* TypeScript strict build and ESLint.
* Browser smoke test: create a board, draw with synthetic pointer events, insert a graph, edit the expression, switch theme, reload and confirm persistence. Capture screenshots in both themes.
* Electron smoke test: launch, confirm the board directory, create/save/reopen, export a PNG.
* Accessibility pass: tab order through home and editor, focus visible, dialog Escape, labels read from the accessibility tree, reduced motion.
* Manual: pen tablet pressure, webcam gestures, 4K scaling, 200 % Windows zoom.

## 5. File plan

| Path | Purpose |
| --- | --- |
| `package.json` | dependencies, scripts, electron-builder config |
| `vite.config.ts` | renderer build, base `./`, test config |
| `tsconfig.json` | strict TypeScript |
| `index.html` | renderer entry |
| `electron/main.ts` | window, IPC, board files, dialogs, permissions, title bar |
| `electron/preload.ts` | typed contextBridge API |
| `scripts/build-electron.mjs` | esbuild for main and preload |
| `scripts/prepare-assets.mjs` | copy MediaPipe WASM, download hand model, generate icons |
| `scripts/make-icon.mjs` | SVG → PNG/ICO |
| `src/main.tsx` | React entry |
| `src/App.tsx` | route between home and editor, theme, settings, toasts |
| `src/styles/tokens.css` | light/dark tokens |
| `src/styles/global.css` | reset, focus, motion, shared primitives |
| `src/components/Home.tsx` | board grid, search, empty state |
| `src/components/BoardCard.tsx` | thumbnail, menu, rename |
| `src/components/Editor.tsx` | board state, history, shortcuts, panels |
| `src/components/TopBar.tsx` | title, save state, undo/redo, actions |
| `src/components/ToolRail.tsx` | tool buttons and shortcuts |
| `src/components/StyleBar.tsx` | colors, widths, fill |
| `src/components/ZoomPill.tsx` | zoom and fit |
| `src/components/CanvasView.tsx` | canvas element, pointer tools, text editor, hand input |
| `src/components/GraphPanel.tsx` | expression list, errors, add/remove |
| `src/components/GesturePanel.tsx` | camera, MediaPipe, preview, controls |
| `src/components/ShortcutsDialog.tsx` | grouped shortcut reference |
| `src/components/SettingsDialog.tsx` | theme, language, grid default, model status |
| `src/components/Dialog.tsx` | native dialog wrapper |
| `src/components/Menu.tsx` | accessible popover menu |
| `src/components/Toast.tsx` | undoable notices |
| `src/engine/types.ts` | element and board types |
| `src/engine/colors.ts` | ink roles and theme resolution |
| `src/engine/viewport.ts` | screen/world transforms, fit and zoom |
| `src/engine/render.ts` | grid, elements, selection, overlay |
| `src/engine/strokes.ts` | perfect-freehand outline and stroke bounds |
| `src/engine/geometry.ts` | bounds, hit test, scaling, intersection |
| `src/engine/graph/parser.ts` | expression tokenizer and parser |
| `src/engine/graph/plot.ts` | sampling, nice steps, labels |
| `src/engine/gestures.ts` | pose classification, One Euro, state machine |
| `src/engine/export.ts` | PNG rendering, thumbnails |
| `src/engine/sample.ts` | welcome board |
| `src/lib/bridge.ts` | bridge types, platform detection, web fallback |
| `src/lib/storage.ts` | debounced save queue, thumbnails |
| `src/lib/theme.ts` | theme application, title bar sync |
| `src/lib/i18n.ts` | English and Russian strings, locale helpers |
| `src/lib/hotkeys.ts` | key matching and shortcut reference data |
| `src/lib/ids.ts` | ID generation |
| `src/lib/clipboard.ts` | element copy/paste data |
| `src/assets/logo.svg` | wordmark and app mark |
| `public/models/hand_landmarker.task` | downloaded gesture model |
| `public/mediapipe/*` | WASM runtime |
| `tests/parser.test.ts` | graph parser |
| `tests/gestures.test.ts` | gesture classifier and filter |
| `tests/geometry.test.ts` | bounds, hit tests, scaling |
| `tests/plot.test.ts` | nice steps and sampling |
| `README.md` | product, build, shortcuts, credits, limitations |
| `LICENSE` | MIT |
| `docs/designs/fikr.md` | this design |
| `.github/workflows/build.yml` | typecheck, test, build on Windows |

## 6. Rollout

1. Implement engine and tests.
2. Implement editor shell and canvas.
3. Implement graph, persistence and home.
4. Implement gestures and packaging.
5. Browser and Electron smoke tests, screenshots, accessibility pass.
6. Publish source, unsigned Windows installer and portable EXE.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Canvas frame drops on long boards | Dirty-flag rendering, point decimation, 80-snapshot history, synthetic 300-stroke test |
| Hand gestures fire accidentally | 120 ms pose stability, pinch hysteresis, fist requires four folded fingers, visible state, off switch |
| Camera permission or model load fails | Explicit error text with the next step, cached model, camera picker, app still fully usable |
| Ink unreadable after theme change | Ink roles resolved per theme; custom colors are not offered in v1 |
| Parser edge cases | Unit tests, clear errors, no `eval` |
| Large images bloat JSON | 25 MB file limit, thumbnail JPEG at 480 px, document the limit |
| Unsigned installer warning | Stated in README; no auto-update in v1 |
| Scope grows before release | Non-goals are explicit; rotation, LaTeX and collaboration deferred |

## 8. Open questions resolved for v1

* **Rotation?** No. Math diagrams are axis-aligned; rotation adds handles and export complexity.
* **Custom colors?** No. Eight ink roles keep both themes legible.
* **Layers panel?** No. Bring forward/back shortcuts are enough for lesson boards.
* **Cloud?** No. Local files are the product promise.
* **Mac build?** Config is present; CI and signing come after the Windows release.
