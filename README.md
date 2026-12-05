# Forja (v1.0.0)

**Forja** is a dark-mode 2D browser-based game engine and level editor built with React, TypeScript, Vite, and Tailwind CSS. It brings together project management, a layered grid map editor, a pixel/smooth drawing studio, a universal asset library, a visual Game UI designer, live playtesting, and one-click **builda.game** export.

---

## Features (v1.0.0)

- **Project Manager & Workspace**
  - Create, clone, pin, search, sort, and configure 2D game projects with custom thumbnails and texture filtering (`Nearest / Pixel Art` or `Linear / Smooth`).
  - Drag-and-drop map cards across a pannable workspace canvas and designate any map as the **Start Map**.

- **Map Grid & Layer Editor**
  - Configurable grid dimensions (`cols × rows`), cell pixel size (`16px`–`64px`), snap-to-grid toggle, and custom background color.
  - **Camera Distance / Zoom**: Per-map camera distance setting (`0.50× Far` to `2.50× Near` with presets for `Far`, `Wide`, `Normal`, `Close`, `Near`). Dynamically centers and tracks the player during playtesting and exports, ready for scripting engine integration.
  - Multi-layer editing with layer visibility, opacity, lock/unlock protection, layer duplication, ordering, and per-instance layer reassignment.
  - **Global vs. In Map** object overrides: place shared Global objects (`Block`, `Character`, `Decoration`, `Prop`), customize individual map instances without mutating Globals, or push changes back / save as a new Global object.
  - Categories are locked after object creation to keep map logic consistent; Blocks are excluded from the **In Map** object browser.
  - Desktop keyboard shortcuts (`V`, `B`/`P`, `E`, `H`, `G`, `M`, `+/-`, `0`, `Arrow` nudge, `Ctrl/Cmd+D`, `Ctrl/Cmd+Z/Y`) and mobile pinch-to-zoom, pan, and overlay drawers.

- **Universal Asset Manager & Drawing Studio**
  - Store reusable **Drawings**, **Audio** clips (with built-in player), and **Objects** across projects.
  - Built-in **Drawing Studio** with Pixel & Smooth canvas modes, custom grid cell subdivisions, multi-layer drawing, rectangular & lasso selection (cut, copy, paste, drag-move), flood fill, shapes, eyedropper, alpha transparency, and saved color swatches.

- **Game UI Builder & Adaptive Controls**
  - Design multiple switchable HUD layouts inside **Project Settings → Game UI** with drag-and-drop positioning and corner resize handles.
  - Supports **Joystick**, directional **Move Buttons**, **Jump Button** (Platformer only), and visual **UI Decorations** (images, drawings, or styled panels).
  - Configure PC keybindings and HUD visibility (`Always`, `Touch Devices Only`, `Hidden`).

- **Live Playtest Runner**
  - Run any map directly inside the editor or from the workspace.
  - Camera follows the player when zoomed in (`0.5×`–`2.5×`) with boundary clamping.
  - Supports **Platformer** physics (horizontal movement, gravity, solid block collision, Jump) and **Top-Down** movement (`4-Way` / `8-Way`) plus NPC movement patterns (`Idle`, `Patrol Horizontal`, `Patrol Vertical`, `Wander`, `Follow Player`).
  - Touch controls automatically adapt to the active player character (horizontal axis in Platformer, 4-way or 360° in Top-Down, and disabled when no player character is placed).

- **Export & Publish to builda.game**
  - Built-in **Builda CLI toolchain** (`.builda-agent/builda` v0.4.188) and **H5 Web SDK** (`builda-sdk.js` v0.38.1) pre-installed and verified with `builda bundle-check`.
  - One-click client bundle export (`.zip`), standalone playable HTML5 game, and Project JSON.
  - Full CLI packaging and publishing workflow via `npm run package:builda` and `./.builda-agent/builda publish builda-web.zip`.

---

## Publishing to builda.game

To package and publish to Builda directly from the repository:

```bash
# 1. Package and validate the H5 bundle with Builda bundle-check
npm run package:builda

# 2. Authenticate your Builda account (opens one-time link)
./.builda-agent/builda auth

# 3. Publish the verified game bundle to Builda
./.builda-agent/builda publish builda-web.zip
```

Or run all in one step:
```bash
npm run package:builda && ./.builda-agent/builda publish builda-web.zip
```

Agent tool setup instruction reference:
```text
Install Builda game tools from https://ai.builda.game/agent/setup.md
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Production Build & Type Check

```bash
npm run lint
npm run build
npm run preview
```

---

## GitHub Pages Deployment

This repository is pre-configured for GitHub Pages:

1. `vite.config.ts` uses `base: './'` so static assets resolve cleanly on any GitHub Pages repository subpath.
2. `public/.nojekyll` disables Jekyll processing.
3. `.github/workflows/deploy.yml` automatically builds `dist/` and deploys to GitHub Pages whenever you push to `main`.

To enable it on GitHub:
1. Open **Settings → Pages** in your GitHub repository.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Push to `main` (or trigger **Deploy to GitHub Pages** manually from the **Actions** tab).

---

## Tech Stack

- **React 19** + **TypeScript**
- **Vite**
- **Tailwind CSS v4**
- **Lucide React**

## License

[MIT](./LICENSE)
