<!-- builda-sdk-version: 0.38.1 -->
# Client & End-to-End Performance Guide

Builda games run inside mobile WebViews (Android Chrome 80+ WebView and iOS WebKit) across HTML5 (Canvas / Pixi / Phaser / Three.js / Cocos Creator), Godot Web, and Unity WebGL. Treat mobile WebView constraints as first-class design boundaries from the start, and always **measure on a real device in a production build before optimizing**.

## 1. End-to-end performance map

A player experiences performance across the whole chain, not just 3D draw-call FPS. Diagnose which stage is the bottleneck before cutting features:

| Stage | Typical symptoms | Primary levers | Companion topic |
| --- | --- | --- | --- |
| Download & cold start | Long loading screen, `ready_timeout` (30s watchdog) | Shrink main bundle, split `res/**` & `audio/**`, call `Builda.runtime.ready()` first, defer non-first-screen work | `./md_bundle_size.md`, `./md_sdk_lifecycle.md` |
| GPU & pixel fill | Heating, throttling after 2–5 min, low FPS, WebGL context lost | Dynamic `?dpr=N` cap, quality tiers + MSAA toggle, lower draw calls/triangles/overdraw, disable heavy shadows & post-processing, precompile shaders | Sections 3 & 5 below |
| HTML/CSS HUD overlay | Combat drops to 12–30 FPS on Mali GPUs while idle is 60 FPS | Remove `backdrop-filter`, rasterize masked SVG icons, avoid `box-shadow`/width animations & `will-change` churn, throttle HUD DOM writes (~12 Hz) | Section 4 below |
| CPU & main thread | Input lag, stutter when enemies/players appear, frame hitches | Hide empty instanced meshes (`visible=false`), skip hidden matrix updates, LOD/throttle distant characters, object pooling, Web Workers for heavy DSP | Sections 5, 6 & `./md_sdk_mic.md` |
| Memory & VRAM | Sudden WebView reload/crash, black textures, OOM on low-RAM phones | Cap decoded texture sizes, use GPU-compressed textures, unload unused scenes/assets, use host `Builda.audio.*`, keep WASM heap lean | Section 7 & `./md_unity_webgl.md` |
| Lifecycle & battery | Phone gets hot in menus/background, uneven frame pacing on 90/120 Hz | Pause loops/timers on `appVisibility` & `pausePanel`, offer 30/60/Unlimited FPS cap with accumulator pacing, scope `setKeepScreenOn` tightly | Section 8 & `./md_sdk_lifecycle.md` |
| SDK bridge calls | Combat hit spikes, rate limits, save/config stalls | Coalesce/cap `playSFX` per frame, batch/debounce saves & logs, read `config.read()` per scene, not per frame, batch `getRoleInfo` | Section 9 & `./md_sdk_events.md` |
| Server / Room & network | `ROOM_BANDWIDTH_LIMIT_EXCEEDED`, fuel/CPU/memory alerts, multiplayer lag | Stay within Room WASM/fuel/command/bandwidth hard limits, event-driven idle phases, binary delta sync (`≤ 4 Hz`), bounded state & checkpoints | Section 10 below |

### Decide which side to optimize first (Client vs Server vs Network)

Before editing code, classify the symptom so you do not waste time tuning the wrong side:

| Observed signal | Bottleneck side | Where to act first | What will NOT help |
| --- | --- | --- | --- |
| Low FPS or stutter even offline, in solo play, or standing still; FPS rises sharply when lowering `?dpr=` | **Client GPU (pixel fill / MSAA)** | Sections 3 & 5 (dynamic DPR, MSAA toggle, overdraw, shadows/post-processing) | Changing Room language or server tick rate |
| Smooth when idle, drops to 12–30 FPS in combat on Mali GPUs; hiding HUD jumps FPS back to 55–60 | **Client HTML/CSS HUD rasterization** | Section 4 (remove `backdrop-filter`, rasterize masked SVGs, stop paint animations, throttle HUD writes) | Batching 3D meshes or optimizing Room code |
| FPS barely changes across `?dpr=1..3`; hiding HUD does not fix it; high JS/WASM frame time or hit spikes | **Client CPU / 3D / SDK bridge** | Sections 5, 6 & 9 (hide empty `InstancedMesh`, skip hidden matrices, `Matrix4.toArray` fast path, pool objects, coalesce `playSFX`) | Lowering texture resolution alone |
| Client FPS is steady (55–60), but remote actions arrive late/bursty or errors report `ROOM_BANDWIDTH_LIMIT_EXCEEDED` / `ROOM_COMMAND_LIMIT_EXCEEDED` / `ROOM_FUEL_WARNING` / `ROOM_MEMORY_LIMIT` | **Server (Room) or wire protocol** | Section 10 (binary delta sync, `≤ 4 Hz` broadcast, AOI/targeted send, bounded loops/state, client physics + server plausibility validation, Rust Room) | Lowering client DPR or simplifying client shaders |
| Client FPS is steady and Room alerts are clean, but the Online client network snapshot (`network_path_snapshot()` in Godot, `networkSnapshot()` in H5/Cocos, `NetworkSnapshot()` in Unity) shows high RTT/jitter or packet loss | **Network path / feel masking** | Client prediction & interpolation, `state-unreliable` for droppable snapshots, smaller packets (Section 10) | Switching Room language alone |

Core mobile WebView realities:

- **Unified memory**: phones have no separate GPU VRAM. OS, WebView, JS/WASM heap, decoded textures, and audio buffers all compete for the same RAM pool; exceeding it causes WebGL context loss or an abrupt WebView termination.
- **Single-threaded main loop**: HTML5, standard Godot Web (`thread_support=false`), and Unity WebGL run gameplay, rendering, GC, and bridge serialization on one main thread. Any synchronous spike > 16 ms drops a 60 FPS frame (> 33 ms drops 30 FPS).
- **Thermal throttling**: a phone that runs at 60 FPS during a 30-second test often throttles within minutes (CPU clocks can drop by more than half, making JS/WASM 2–2.5x slower). Leave thermal headroom.
- **GPU family differences**: Adreno and Mali GPUs have very different cost profiles — a scene that is CPU-bound on Adreno can be severely GPU-raster-bound by HTML HUD repaints on Mali.
- **Browser compatibility baseline**: keep shipped JavaScript compatible with Chrome 80+ / iOS WebKit and avoid assuming desktop GPU extensions or unlimited memory.

## 2. Startup & first-screen latency

1. **Keep the first bundle small**: even though the default main bundle limit is 200 MiB, the Builda App downloads the whole main bundle before entering the game. Move non-first-screen 3D models, large textures, levels, and packs to `res/**`, and move BGM/SFX to `audio/**` in `assets.zip` (see `./md_bundle_size.md` and `./md_sdk_assets.md`).
2. **Call `Builda.runtime.ready()` immediately**: call it as the first line in the entry script / first scene before asset preloading or UI dialogs. The App's native loading screen covers the page until `ready` arrives and closes the game if no host call happens within 30 seconds of page load (see `./md_sdk_lifecycle.md`).
3. **Avoid frame-1 stalls**: do not synchronously parse huge JSON tables, decode every audio file, or instantiate all level prefabs in one frame. Load the title/lobby first, then stream gameplay assets asynchronously with visible progress and retry handling.
4. **Subset fonts**: never bundle a raw 10–20 MB CJK font; subset closed-set UI copy (or use system fonts in HTML5) per `./md_godot_i18n.md` and `./md_unity_webgl.md`.

## 3. Dynamic DPR (render resolution cap, controlled by the host App)

> The examples and export configuration in this section focus on Godot Web; HTML5 projects (pixi/phaser/three/canvas) work the same way — put `mobile-perf.js` in `<head>` before the engine/renderer initializes, and pass the overridden `window.devicePixelRatio` into your renderer's `resolution` / `setPixelRatio` option. Unity's Builda WebGL template already has `?dpr=N` control built in.

High-DPI phones render the web canvas at 2–3x device pixels, making the GPU shade 4–9x more fragments, which causes heating and frame drops. On weaker or older WebKit it can also exhaust WebGL memory, showing up as lost contexts and failed lighting/shadow rendering.

To address this, put a tiny `mobile-perf.js` in the bundle that overrides `window.devicePixelRatio` before the engine creates its canvas, lowering the render buffer.

Key point: the value is decided by the host App and passed in via the URL parameter `?dpr=`. The web side only executes it and makes no device/OS judgment at all (the browser cannot get the iPhone/iPad model anyway). The App decides based on the device and appends the parameter.

### Usage: the App appends `?dpr=N` to the URL when launching the game

```text
.../index.html?dpr=1     soft / most compatible (old, weak devices)
.../index.html?dpr=2     compromise
.../index.html?dpr=3     sharpest (new devices)
.../index.html?dpr=0     (or omitted) no cap, use the device's native DPR
```

- `?dpr=` can coexist with other parameters (matched by `[?&]dpr=`, position does not matter), e.g. `?builda_token=...&dpr=2`.
- Rule: if `?dpr=N` is present and N>0, cap `devicePixelRatio` at N; otherwise use native.

### Integration: two steps

#### 1. Put `mobile-perf.js` in the export directory

File content (`build/web/mobile-perf.js`; make sure it is in the bundle after export):

```js
// Render-resolution cap, driven ONLY by a ?dpr= URL parameter.
// The HOST APP decides the value and appends it when launching the game.
// Must run before the engine sizes its canvas (loaded from <head>).
(function () {
  try {
    var m = (location.search || "").match(/[?&]dpr=(-?[0-9.]+)/)
    if (!m) return;             // no param -> native DPR
    var cap = parseFloat(m[1])
    if (!(cap > 0)) return;     // ?dpr=0 (or invalid) -> explicit no cap
    var real = window.devicePixelRatio || 1
    if (real > cap) {
      Object.defineProperty(window, "devicePixelRatio", {
        configurable: true,
        get: function () { return cap; },
        set: function () {}     // tolerate engine assignments
      })
      console.log("[mobile-perf] DPR " + real + " -> " + cap)
    }
  } catch (e) {}
})()
```

#### 2. Load it in the Web export preset's `html/head_include`

It must come before the Godot loader. The Web preset in `export_presets.cfg`:

```ini
html/head_include="<script src=\"mobile-perf.js\"></script><script src=\"builda-sdk.js\"></script>"
```

`mobile-perf.js` must be placed before `builda-sdk.js` / the Godot engine script, because the `devicePixelRatio` override must take effect before the engine creates the WebGL context / sets the canvas size. Changing it after the engine starts is too late; the canvas has already been allocated at native DPR.

### Key points / pitfalls

1. Must run before the engine: it can only run in `<head>`, before the Godot/H5 loader. Putting it in GDScript (`_ready`) is already too late; by then the canvas/context has been created at native DPR. So the decision of "which DPR to use" must be made at the earliest JS layer or passed in by the App.
2. Keep the judgment in the host: the browser UA contains no iPhone/iPad model, and 14 vs. 12/13 with the same screen cannot be distinguished, so device tiering can only rely on the App. The web side makes no judgment and only honors `?dpr=`.
3. Export keeps it: Godot export only generates `index.*` and will not overwrite a hand-placed `mobile-perf.js`; but make sure it ends up in the final bundle — the packaging script needs to stage it.
4. Debugging: just add `?dpr=1/2/3/0` to the URL to compare on any machine, no repackaging needed.
5. **In-game quality presets & MSAA**: for 3D games, pair host `?dpr=` with optional in-game graphics presets (e.g. Low / Medium / High capping internal pixel ratio at `1 / 1.5 / 2`, defaulting to Medium on phones or Low on weak mobile GPUs, and exposing antialiasing as a separate toggle because `antialias: true` stacks 4× MSAA on top of high DPR).

## 4. HTML/CSS HUD overlays over a WebGL/3D canvas

When an HTML HUD sits on top of a WebGL canvas, every DOM repaint triggers browser GPU rasterization (`EndRaster`). On mid/low-end mobile GPUs — especially **Mali** — HUD repaints frequently cost more GPU time than the entire 3D scene and are a leading cause of "smooth when idle, 15–30 FPS in combat".

- **Never use `backdrop-filter: blur(...)` over a 3D/WebGL canvas**: each blurred button/panel forces the browser to read back and blur the 3D framebuffer every frame. Delete `backdrop-filter` at the source instead of overriding it with `backdrop-filter: none` in a later stylesheet: CSS minifiers targeting older Chrome (e.g. Chrome 80–81) can collapse `backdrop-filter: none; -webkit-backdrop-filter: none` and drop the unprefixed rule, silently re-enabling blur only in production builds while dev mode looks fine. Always verify active styles in the built bundle with `getComputedStyle`.
- **Never animate paint-triggering CSS properties**: do not animate `box-shadow`, `filter`, or `width`/`height` on HUD bars, warning glows, or tutorial rings — they force full layer repaints every frame. Pre-render the glow/border as a static overlay element and animate only `opacity` or `transform` on a persistent compositor layer (`will-change: opacity`). Also verify that no legacy stylesheet defines a duplicate animation on the same element.
- **Never use `<svg>` with `<mask>` or filters inside repainting UI**: masked SVGs force offscreen canvas allocation and compositing on every repaint (button press, shake, disabled state, or a nearby toast overlapping the layer). Switching to `<img src="...svg">` does not remove this cost — rasterize used SVG icons on demand onto a `<canvas>` and cache them as bitmap PNG/blob URLs sized to `buttonSize × DPR` (pre-warming active skill/bar icons on level entry).
- **Never put `will-change: transform/opacity` on short-lived elements**: floating damage numbers, status popups, and loot labels that appear and disappear frequently must **not** carry `will-change`. Promoting and tearing down a compositor layer on every spawn/hide costs far more GPU time than painting them on the shared HUD layer.
- **Never put `transition: transform` on frequently tapped buttons**: a short press transition promotes a temporary compositor layer and tears it down on every tap, causing a full repaint per tap. Apply instant pressed state changes without CSS transitions on combat/action buttons.
- **Dirty-check and throttle HUD writes**:
  - Never write DOM `textContent` or `style` when the displayed value/length has not changed.
  - Batch periodic HUD updates (HP/MP bars, cooldown masks, boss bars, numeric readouts) onto a fixed UI tick of ~10–12 Hz (`1 / 12 s`) instead of every render frame; keep smooth world-to-screen position tracking on `transform` (compositor-only, no repaint) and remove CSS width transitions from health bars.
  - Cap 2D `<canvas>` minimap redraws (e.g. ≤ 20 Hz) instead of redrawing the whole canvas on every camera movement frame.

### Example: compositor-only glow animation & 12 Hz dirty-checked HUD tick

```css
/* Bad: animates box-shadow every frame -> forces full GPU repaint (EndRaster) on Mali */
/* .hp-bar.combat { animation: pulse-shadow 1s infinite; } */

/* Good: static pre-rendered glow overlay; animate opacity only on a persistent layer */
.hp-glow {
  position: absolute; inset: 0; pointer-events: none;
  box-shadow: 0 0 10px 2px rgba(255, 48, 48, 0.85);
  will-change: opacity;
  animation: pulse-opacity 1s ease-in-out infinite;
}
@keyframes pulse-opacity { 0%, 100% { opacity: 0.2; } 50% { opacity: 1; } }
```

```js
// Dirty-check + 12 Hz UI tick (keep transform position updates per-frame if needed)
const UI_DT = 1 / 12;
let uiAccum = 0;
let lastHpText = "";
let lastHpPct = -1;

function updateHud(dt, hp, maxHp) {
  uiAccum += dt;
  if (uiAccum < UI_DT) return;
  uiAccum %= UI_DT;

  const hpText = hp + "/" + maxHp;
  if (hpText !== lastHpText) {
    hpLabelEl.textContent = hpText;
    lastHpText = hpText;
  }
  const pct = Math.round((hp / Math.max(1, maxHp)) * 100);
  if (pct !== lastHpPct) {
    hpFillEl.style.transform = "scaleX(" + (pct / 100) + ")";
    lastHpPct = pct;
  }
}
```

## 5. GPU & 3D rendering budgets

- **Control draw calls and triangles**: on mobile WebGL, keep active draw calls `< 100` (ideally 50–80) and low-end mobile triangles under ~150k per frame. Remember that backface-shell outlines **double** the triangle count of outlined meshes. Pack UI and sprites into atlases, share materials/shaders, and use GPU instancing (`MultiMesh` / `InstancedMesh` / sprite batching) for repeated geometry.
- **Hide empty instanced meshes (`visible = false`)**: never leave an `InstancedMesh` visible with `count = 0`. Renderers such as Three.js still switch shaders, bind textures, and upload attributes/uniforms every frame for visible zero-count meshes — dozens of unloaded enemy/projectile pools can easily burn 5–10 ms/frame on a throttled phone:

```js
mesh.count = activeCount;
mesh.visible = activeCount > 0;
if (outlineMesh) {
  outlineMesh.count = nearOutlineCount;
  outlineMesh.visible = nearOutlineCount > 0;
}
```
- **Do not rely on vertex-shader early exit to save GPU cost**: discarding instances (such as grass blades) inside a vertex shader still executes the vertex shader for every instance. On Low quality, reduce the actual instance count or set the mesh `visible = false` completely.
- **Distance-based LOD & outline culling**: swap distant trees, props, and walls to low-poly LODs early; disable backface outlines on distant enemies/players (keeping them only on elites, telegraphs, or near targets); pull fog and far-clip distances closer on Low quality.
- **Cut overdraw and heavy post-processing**: avoid stacked full-screen semi-transparent layers and dense overlapping translucent foliage/particles. Prefer baked lighting, matcaps, or unlit stylized shaders over real-time per-pixel shadows, SSAO, heavy multi-pass bloom, depth-of-field, or dynamic reflections.
- **Precompile shaders during loading**: first-time WebGL shader compilation when a skill VFX, dissolve effect, or new enemy first enters view can stall a mobile main thread for 100–350 ms. Precompile scene, monster, and VFX materials (including all active `#define` variants such as fog, instancing, and outlines) during loading (e.g. `renderer.compile` / `compileAsync`), and inspect program count (`renderer.info.programs.length` in Three.js) after entering gameplay to catch missed variants.
- **Avoid per-frame canvas/DOM churn**: never resize the WebGL canvas every frame, avoid Canvas 2D `ctx.getImageData()` and per-frame shadow blur, and do not read layout properties (`offsetWidth`, `getBoundingClientRect()`) inside an animation loop.

## 6. CPU, main thread, animation & GC smoothness

- **Pool hot objects**: pre-allocate and reuse bullets, enemies, damage popups, particles, and temporary math vectors/arrays. Per-frame `new` / `instantiate()` / `queue_free()` / `Instantiate()` / `Destroy()` storms cause GC spikes in JS/Unity and frame hitches in Godot.
- **Skip matrix updates on hidden subtrees**: disable unconditional scene-wide matrix recursion for hidden pools, character-creator previews, cutscene actors, and culled off-screen entities; update world matrices only for visible root subtrees before rendering.
- **Tiered updates for remote players and NPCs**:
  - Stop spring-bone/secondary physics (hair, cloth, capes) on remote characters beyond a distance threshold (e.g. > 11 m with 1 m hysteresis) and disable them completely on Low quality.
  - Throttle distant characters (e.g. > 15 m) to alternate-frame animation and transform updates (accumulating delta so playback speed stays unchanged) and skip skeleton/matrix recomputation on skipped frames.
- **Prune constant skeletal animation tracks**: exported clips often include position, rotation, and scale tracks for every bone even when 80%+ are identical to the rest pose. Stripping constant position/scale tracks at import or load time can nearly halve animation mixer CPU time (keep rotation tracks if procedural systems such as hit-flinch add offsets and rely on the clip to overwrite them).
- **Patch `THREE.Matrix4.prototype.toArray` in Three.js skinned-mesh games**: `Skeleton.update` calls `Matrix4.toArray` once per bone per frame to write into a `Float32Array`. Because Three.js's built-in implementation assigns element by element and other callers pass plain `Array`s, older mobile WebView V8 engines (e.g. Chrome 80–90) deoptimize it into a polymorphic slow path (measured ~10x slower per skeleton on throttled phones). Patch it once at startup with a `Float32Array.set` fast path (checking bounds first so out-of-bounds callers keep the original behavior instead of throwing), falling back to the original method for all other targets:

```js
const origToArray = THREE.Matrix4.prototype.toArray;
THREE.Matrix4.prototype.toArray = function (array = [], offset = 0) {
  if (array instanceof Float32Array && offset >= 0 && offset + 16 <= array.length) {
    array.set(this.elements, offset);
    return array;
  }
  return origToArray.call(this, array, offset);
};
```
- **Guard physics and delta time**: clamp frame `delta` (e.g. `<= 0.05s` or `0.1s`) so a tab switch or GC hitch does not cause a physics spiral of death. Use primitive colliders (circle/box/sphere/capsule) rather than concave trimeshes, cap active physics/AI/pathfinding work per tick, and disable physics on sleeping or decorative objects.
- **Keep heavy compute off the main thread**: do not run heavy DSP, compression, or large procedural generation inside the render/update loop. For microphone voice analysis, keep PCM processing in a dedicated Web Worker (see `./md_sdk_mic.md`).

## 7. Memory & VRAM discipline

- **Budget decoded GPU memory, not zip size**: file compression shrinks download size, not GPU memory. One 2048×2048 RGBA texture takes ~16 MiB uncompressed in memory (~21 MiB with mipmaps) even if the PNG is only 200 KB on disk.
  - Size textures for phone viewports (256–1024 px for most sprites/props; reserve 2048 px for shared atlases).
  - Use GPU-compressed textures (`.ktx2` / ETC2 / ASTC) for large 3D/background textures when the engine supports them, and disable mipmaps on 2D UI textures.
  - For HTML UI icon sets, avoid decoding one giant spritesheet atlas if only a few dozen icons are used on screen — rasterizing/loading only active icons saves tens of MB of decoded memory.
- **Release assets on scene transitions**: explicitly unload unused level textures, meshes, geometries, render targets, and listeners when leaving a level or screen (in Pixi/Three.js call `.destroy()` / `.dispose()`; in Godot drop references and free detached nodes; in Unity unload unused AssetBundles / call `Resources.UnloadUnusedAssets()` on transition screens, not mid-combat).
- **Use native host audio**: put BGM and SFX in `assets.zip` under `audio/**` and play them through `Builda.audio.*` (see `./md_sdk_assets.md`). Native host playback avoids holding megabytes of decoded PCM audio in WebView RAM.
- **Keep WASM heap conservative**: on Unity WebGL, `Maximum Memory Size` must be `≤ 1 GiB` (see `./md_unity_webgl.md`), and real-world mobile targets should stay well below that (ideally `256–512 MiB`). Use LZ4 or uncompressed AssetBundles rather than LZMA (which decompresses completely into memory).

## 8. Lifecycle, frame pacing & thermal control

- **Pause everything when hidden or paused**: subscribe to both `appVisibility` and `pausePanel` and merge them (`!appVisible || pausePanelVisible`, see `./md_sdk_lifecycle.md`). When backgrounded, pause gameplay simulation, timers, animations, and rendering work so the WebView stops burning battery/CPU in the background.
- **Frame-rate cap & pacing on 60/90/120 Hz phones**:
  - Locking low-end phones to a steady 30 FPS feels noticeably smoother than bouncing between 40–60 FPS; turn-based, puzzle, card, or menu screens should cap at 30 FPS or render on demand.
  - On 90/120 Hz displays, running uncapped when a frame takes 8–11 ms causes frequent missed refreshes and heat. Offer a user-selectable refresh-rate cap (`30 / 60 / Unlimited`).
  - Avoid naive integer frame-skipping (`floor(hz / 60)`), which often feels choppier than uncapped. Use beat-accumulator pacing (draw when within ~2 ms of the next target timestamp, advancing by `1000 / cap`). If you display or estimate screen refresh rate from `requestAnimationFrame` intervals, use a low percentile (e.g. P20) rather than the median — dropped frames only lengthen intervals and cause the median on a 120 Hz screen to misread as 60 Hz.
- **Scope keep-screen-on tightly**: call `Builda.runtime.setKeepScreenOn(true)` only during idle/watching states that truly need it, and call `setKeepScreenOn(false)` when leaving that state (never call it every frame; see `./md_sdk_lifecycle.md`).

## 9. SDK bridge call hygiene

Most SDK calls cross the WebView/engine bridge (`getRoleInfo` / `getServerTime` go over HTTP directly, but are still network requests; on Godot/Unity every call serializes JSON across `JavaScriptBridge` / `jslib`). Never put SDK calls in a per-frame loop:

- **`Builda.audio.playSFX(path, opts)`**: each call crosses the native host bridge (~2 ms main-thread cost on real devices). In combat, **coalesce identical sounds within the same frame** and cap simultaneous SFX per hit/burst (e.g. 1–2 SFX) so multi-hit AoE attacks do not cause frame spikes:

```js
const sfxThisFrame = new Set();
const MAX_SFX_PER_FRAME = 2;

function queueSfx(path, volume = 1.0) {
  if (sfxThisFrame.size >= MAX_SFX_PER_FRAME || sfxThisFrame.has(path)) return;
  sfxThisFrame.add(path);
  Builda.audio.playSFX(path, { volume });
}

function endFrame() {
  sfxThisFrame.clear();
}
```
- **`Builda.config.read(table)`**: the runtime already caches each table in memory and rechecks it in the background at most once a minute, so repeated reads are cheap on HTML5. On Godot/Unity each call still serializes the whole table across `JavaScriptBridge` / `jslib`, so do not call it every frame: read at startup, scene entry, or a natural checkpoint (e.g. round start) and reuse the result within that scene. Re-read at those points so published config updates still reach players.
- **`Builda.privateKV.*`**: debounce and batch writes at natural checkpoints (level clear, round end, screen exit) within limits (`≤ 32 KB` per value, `≤ 32` keys per batch, `≤ 100` live keys; see `./md_sdk_player.md`). Never save on every frame or every small increment.
- **`Builda.logEvent` / `Builda.trackEvent`**: track meaningful actions and errors only. Each client has a token bucket of 60 burst + 3/s refill (see `./md_sdk_events.md`). Never log every frame or every network tick.
- **`Builda.getRoleInfo(roleIds)`**: query in batches (up to 32 IDs) and cache public player profiles in memory for the session.
- **Deterministic errors**: never retry deterministic failures (`BAD_KEY`, `VALUE_TOO_LARGE`, `QUOTA_EXCEEDED`, `200452`) in a tight loop.

## 10. Server-side (Room) performance

For multiplayer games running authoritative Room servers on Builda Online (`https://ai.builda.game/online/releases/0.38.1/setup.md`), every Room executes inside a bounded WASM sandbox with strict runtime, memory, output, and bandwidth ceilings. Authoritative machine-readable values ship in `contracts/resource-limits.json`, with full guidance in the installed Online Skill's `references/resource-limits.md`, `references/payload-optimization.md`, `references/plan-gate.md`, `references/room-typescript.md`, and `references/room-rust.md`.

### Mental model: lightweight single-threaded Actor (Durable-Object style)

Do not design a Builda Online Room like a monolithic, always-on dedicated MMO process. Each Room behaves like a **lightweight, single-threaded, stateful, snapshottable Actor** (similar in execution model to Cloudflare Durable Objects):

- **Scale out by sharding into small Rooms, not packing one giant Room**: Room broadcasts and player interactions grow as $O(N^2)$. Even though configuration allows up to 50 players per Room, split lobbies, cities, and open worlds into compact channel, zone, or shadow Rooms (connected via room switching) sized to what the gameplay actually needs.
- **Separate hot in-Room state from global/persistent state**: keep only current-match authoritative hot state inside Room memory and checkpoints. Put cross-Room shared data (markets, global leaderboards, counters) in **Game Data** and long-lived player assets in **Player Data**. Never build a single immortal "super Room" as a global database or central coordinator.
- **Stay event-driven and avoid idle ticking (hibernation mindset)**: run periodic `onTick` loops only during active gameplay. Keep waiting, lobby, turn-based, card, and settlement phases strictly event-driven (no work and no broadcasts when nothing changed), and call `disconnect("game_completed")` promptly after settlement so finished Rooms are reclaimed.

### Client simulation + server plausibility validation (recommended for real-time 3D/action/FPS)

Running full 3D physics engines, full-map collision meshes, or heavy raycast/BVH simulation inside a 64 MiB single-threaded WASM Room burns memory and fuel quickly and hurts mobile game feel under real network latency. Split responsibilities cleanly into two layers:

- **Spatial, physics & game-feel layer (client computes, Room validates plausibility)**: let the client run 60 FPS movement, 3D collisions, aiming, and hit-part detection using native engine physics. The Room does not load heavy 3D scene geometry; instead it performs fast, bounded plausibility checks:
  - Movement: check max displacement/speed per `deltaMs` and map bounds (blocks teleports and speedhacks).
  - Combat & hits: check fire rate / cooldown / ammo, alive state, weapon range, and rough attacker-to-target aim angle / bounding-volume tolerance ("could this shot plausibly hit that target?"). Add minimal 2D grid or AABB blockers only if the gameplay truly needs line-of-sight checks.
- **Rules, math, economy & settlement layer (strictly server-authoritative)**: damage formulas, HP deduction, death, cooldowns, ammo/currency/inventory changes, drops, scores, match winner, `Player Data` / `Game Data` writes, and `doOrder` payment fulfillment must **always** be computed by the Room. Clients report actions/hit events — never trust client-reported damage values, HP, rewards, or win claims.
- **Anti-cheat trade-off**: plausibility validation stops blatant cheats at a fraction of the WASM CPU/memory cost while keeping responsive 60 FPS controls, at the cost of not 100% preventing subtle client-side cheats (such as aimbots or minor wall-peeking without server map geometry). Tighten server checks selectively for high-stakes competitive modes while staying inside the 64 MiB / fuel budget.

### Hard limits & warning thresholds

| Resource | Warning threshold | Hard limit | Effect when exceeded |
| --- | ---: | ---: | --- |
| Room WASM linear memory | — | 64 MiB | Allocation fails or Room is closed protectively |
| Single complete `CYR1` frame | — | 65,535 bytes | Refused by SDK/runtime (includes 14-byte header + type + payload) |
| Serialized checkpoint | — | 4 MiB | Checkpoint/restore fails |
| Fuel per lifecycle callback | 200,000,000 | 2,000,000,000 | Warning alert at 200M; runaway callback aborted at 2B (execution-time protection also applies) |
| Host commands per callback | — | 256 | `ROOM_COMMAND_LIMIT_EXCEEDED` or protective close |
| Host output (per callback / per Room per second) | — | 1 MiB / 4 MiB/s | Output rejected or protective close |
| Per-user bandwidth (up / down, 5s avg) | 10 / 40 KB/s | 20 / 80 KB/s | Gameplay message dropped with `ROOM_BANDWIDTH_LIMIT_EXCEEDED` (2× rate allowed in any 1s burst; `1 KB = 1024 B`) |
| Per-Room bandwidth (up / down, 5s avg) | `10 × effective_users` / `40 × effective_users` KB/s | `20 × effective_users` / `80 × effective_users` KB/s | Same as above; `effective_users = min(active_users + 1, max_players)` |
| Room logs (entry / rate / bytes / buffer) | — | 2048 B / 20/s / 16 KiB/s / 256 KiB | Excess logs dropped and counted (`dropped_events` / `dropped_bytes`); never closes Room |

### CPU, tick & callback design

- **Stay event-driven outside active gameplay**: do not run heavy per-tick logic or periodic broadcasts during waiting, empty-Room, lobby, or finished phases — react only to join, leave, ready, lock/release, and countdown events.
- **Bound every loop and entity count**: cap every loop, pathfinding step, Bot AI decision, projectile list, and queue by `max_players` or a fixed constant. Never emit one Host command per object, per tile, or per player; aggregate updates into bounded batches within the tick.
- **Never block `onTick` on async I/O**: start async cloud/player/game data operations via `runAsync` / `spawn_local`, handle `CloudStateError` inside the Room (uncaught exceptions terminate the Room), and never rely on log writes succeeding for business logic.
- **Close finished Rooms promptly**: for non-looping matches, broadcast final settlement, wait for players to leave with a bounded fallback countdown in migratable state, and call `disconnect("game_completed")` so idle finished Rooms are reclaimed promptly.

### Memory & checkpoint hygiene (TypeScript & Rust Rooms)

- **Budget total WASM memory, not just checkpoint size**: 64 MiB covers retained collections and their spare capacity, nested heap allocations, call stack, decode/encode buffers, checkpoint buffers, and SDK overhead — a small checkpoint does not prove peak memory fits.
- **Inventory and cap every growing collection**: every array/`Vec`, map, queue, history buffer, and cache must have an explicit owner, max entries, overflow policy, and cleanup trigger on player final-leave or round reset.
- **Avoid per-tick clone and serialization amplification**: borrow state and serialize a shared payload once per update instead of cloning full state (`self.clone()`), building giant intermediate JSON trees, or re-serializing the same state once per recipient.
- **Keep checkpoints minimal and authoritative**: persist only authoritative recovery state (scores, timers, entity IDs, pending settlement/dedup keys). Keep rebuildable indexes and scratch buffers out of snapshots (`#[serde(skip)]` in Rust with bounded rebuild on restore) and prune departed players / expired entities at round boundaries.
- **Watch WASM linear memory high-water marks**: `Vec::clear()` retains capacity and freeing objects does not always shrink reported WASM linear memory. Replace unusually large one-off buffers at round boundaries and test 20+ round-reset or player join/leave cycles to verify live counts and checkpoint bytes return to baseline.

### Network bandwidth & payload optimization

- **Estimate worst-case egress up front**: `output/s ≈ encoded_bytes × sends/s × actual_receivers`, calculated at `max_players` and worst-case entity count (including frame headers and chunk metadata). Broadcasts multiply by every connected receiver; `sendToUser` / `send_to_user` counts only target connections.
- **Binary and delta first**: encode gameplay packets in compact binary (`Uint8Array` / `&[u8]`) with fixed-width integers, bitmasks, enums, and quantized coordinates/angles rather than verbose JSON (`broadcastJson` is for debugging or low-frequency messages only). Send deltas and events instead of full world snapshots every tick.
- **Decouple `tickRate` from broadcast rate**: start state sync at `≤ 4 Hz` and increase only when gameplay truly requires it. Carry droppable snapshots on `state-unreliable` with client interpolation/prediction, and reserve reliable channels for critical state transitions.
- **Scope sends and avoid flooding retries**: use targeted sends or area-of-interest (AOI) filtering for large/long-lived worlds instead of broadcasting the entire world to every player. On `ROOM_BANDWIDTH_LIMIT_EXCEEDED`, never resend immediately in a loop — reduce frequency, scope, or fields and use bounded idempotent retries for critical actions.
- **Chunking and compression trade-offs**: prefer redesigning oversized messages as summaries, deltas, or pages before chunking (chunking does not bypass per-callback or per-second output limits). Benchmark compression only on large, repetitive payloads — compressing small messages increases CPU and latency.

### Choosing or changing Room language (prefer Rust by default)

- **Default to Rust for all new Rooms (including H5)**: because each Room is a compact WASM Actor under a 64 MiB memory cap and strict callback fuel/time budgets, Rust compiles directly to native WASM with zero JS runtime overhead, no GC pauses, and far more headroom for ticks, entities, Bots, and binary codecs.
- **When TypeScript still fits**: consider TypeScript only for lightweight, low-frequency event-driven/turn-based Rooms when the author explicitly prefers reusing JS/TS protocol or pure game rules with an H5 client.
- **Preserve existing Rooms & match the real bottleneck**: do not silently migrate an already working TypeScript Room — profile and cut unnecessary work first, and remember that changing Room language does not fix client FPS or network round-trip latency.

### Typical server scenarios: concrete steps & Rust examples

#### Scenario S1: Real-time 3D/FPS/action Room hitting fuel/memory limits or sluggish movement

1. Keep 3D character movement, collision meshes, and raycast hit detection on the client for 60 FPS feel.
2. In the Room, validate movement displacement against `max_speed * delta_ms` (+ jitter tolerance) and map bounds.
3. On a client-reported hit (`target_id`, `hit_part`), validate cooldown, alive state, max weapon range, and rough aim-cone / bounding-radius plausibility, then compute damage, HP deduction, and death authoritatively in the Room:

```rust
fn validate_and_apply_hit(
    attacker: &mut PlayerState,
    target: &mut PlayerState,
    aim_dir: [f32; 3], // normalized client aim direction
    hit_part: u8,      // 0 = body, 1 = head
    now_ms: u64,
) -> Option<u16> {
    if !attacker.alive || !target.alive { return None; }
    if now_ms.saturating_sub(attacker.last_fire_ms) < FIRE_COOLDOWN_MS { return None; }
    attacker.last_fire_ms = now_ms;

    let dx = target.pos[0] - attacker.pos[0];
    let dy = target.pos[1] - attacker.pos[1];
    let dz = target.pos[2] - attacker.pos[2];
    let dist_sq = dx * dx + dy * dy + dz * dz;
    if dist_sq > MAX_RANGE * MAX_RANGE || dist_sq < 1e-6 { return None; }

    // Rough plausibility check: dot product vs generous angular tolerance (no heavy 3D mesh needed)
    let inv_dist = dist_sq.sqrt().recip();
    let cos_angle = (dx * aim_dir[0] + dy * aim_dir[1] + dz * aim_dir[2]) * inv_dist;
    if cos_angle < MIN_HIT_COS { return None; }

    // Damage, HP, and death remain strictly server-authoritative
    let dmg = if hit_part == 1 { HEAD_DAMAGE } else { BODY_DAMAGE };
    target.hp = target.hp.saturating_sub(dmg);
    if target.hp == 0 { target.alive = false; }
    Some(dmg)
}
```

#### Scenario S2: Bandwidth or Host-command overflow (`ROOM_BANDWIDTH_LIMIT_EXCEEDED` / `ROOM_COMMAND_LIMIT_EXCEEDED`)

1. Estimate worst-case egress first (`encoded_bytes × broadcast_hz × max_players`).
2. Decouple simulation tick from network broadcast with a fixed accumulator (`≤ 4 Hz` default = 250 ms).
3. Pack only dirty entities into **one** compact binary buffer per broadcast (fixed-width quantized integers instead of per-entity JSON messages) and send on `state-unreliable`:

```rust
const SYNC_INTERVAL_MS: u32 = 250; // 4 Hz default state sync

fn maybe_build_delta_packet(
    sync_accum_ms: &mut u32,
    delta_ms: u32,
    players: &[PlayerState],
    out: &mut Vec<u8>, // reused bounded scratch buffer
) -> bool {
    *sync_accum_ms = sync_accum_ms.saturating_add(delta_ms);
    if *sync_accum_ms < SYNC_INTERVAL_MS { return false; }
    *sync_accum_ms %= SYNC_INTERVAL_MS;

    out.clear();
    let dirty_count = players.iter().filter(|p| p.dirty).count().min(u8::MAX as usize) as u8;
    if dirty_count == 0 { return false; }
    out.push(dirty_count);
    for p in players.iter().filter(|p| p.dirty).take(dirty_count as usize) {
        out.extend_from_slice(&p.short_id.to_le_bytes());          // 2 bytes
        out.extend_from_slice(&((p.pos[0] * 100.0) as i16).to_le_bytes()); // quantized cm
        out.extend_from_slice(&((p.pos[2] * 100.0) as i16).to_le_bytes());
        out.extend_from_slice(&p.hp.to_le_bytes());                // 2 bytes
    }
    true // caller clears dirty flags and emits ONE broadcast on state-unreliable
}
```

#### Scenario S3: Memory or checkpoint growth in long-lived / looping Rooms

1. Inventory every `Vec`, `HashMap`, queue, and cache with a hard cap (`MAX_PLAYERS`, `MAX_PROJECTILES`, `MAX_EVENTS`).
2. Mark rebuildable spatial indexes or scratch buffers `#[serde(skip)]` so checkpoints stay minimal and well below 4 MiB; rebuild them deterministically in restore.
3. On final `onLeave` and round reset, remove departed players and expired entities; if a Room is non-looping, broadcast settlement and call `disconnect("game_completed")` after a bounded countdown.
4. If one Room still nears limits because too many players share a single lobby/world, shard across multiple smaller Rooms (connected via room switching) and store cross-Room state in **Game Data** / **Player Data**.

### Server-side verification & online diagnostics

- **Check local Room Mock `resource_diagnostics`**: the local Mock measures frame sizes, Host command counts, callback/per-second output, bandwidth windows (with 25% local scheduling headroom), and serialized checkpoint size (probed every 5 seconds) in `warn` mode, reporting peaks via `room_mock_resource_warning` on stderr and `GET /health`. Resolve every warning and rerun tests before deploying.
- **Respect Mock boundaries**: source/native local Mocks do **not** simulate online CPU/fuel, WASM linear memory, real WebRTC/TURN latency, or cluster capacity — never certify online capacity or switch Room language from Mock timings alone.
- **Monitor online alerts and logs**: after authorized online tests or release, run `builda-online alerts --since 30m --limit 100 --json` (`ROOM_FUEL_WARNING`, `ROOM_CPU_WARNING`, `ROOM_MEMORY_LIMIT`, `ROOM_BANDWIDTH_LIMITED`, `ROOM_EXECUTION_TIMEOUT`, etc.) and correlate with `builda-online logs <room-id>` per the `builda-online-diagnostics` Skill.

## 11. Engine-specific quick checklists

### HTML5 (Canvas / Pixi / Phaser / Three.js / Cocos Creator)

- Include `mobile-perf.js` before `builda-sdk.js` and engine scripts; pass `window.devicePixelRatio` into the renderer (`resolution` / `setPixelRatio`).
- Eliminate `backdrop-filter`, masked SVGs in repainting buttons, `box-shadow`/width animations, `transition: transform` on action buttons, and `will-change` on short-lived floating text; dirty-check and throttle HUD DOM updates (~12 Hz).
- Set `visible = false` on empty `InstancedMesh`es, skip world-matrix updates on hidden subtrees, patch `THREE.Matrix4.prototype.toArray` with the `Float32Array.set` fast path for skinned characters, precompile shaders, and `.destroy()` / `.dispose()` unused textures, geometries, and materials on scene exit.
- Disable source maps, enable minification/tree-shaking, verify effective CSS in built `dist`, and keep shipped JS compatible with Chrome 80+.

### Godot Web

- Keep `mobile-perf.js` before `builda-sdk.js` in `html/head_include` and verify it is staged into the exported zip.
- Web exports are single-threaded (`thread_support=false`): keep `_process` / `_physics_process` lean and avoid heavy GDScript loops or per-frame `JavaScriptBridge.eval` serialization.
- Use the `gl_compatibility` renderer; avoid heavy 3D dynamic shadows, SDFGI, volumetric fog, and complex post-processing on mobile WebGL.
- Use `MultiMeshInstance2D`/`MultiMeshInstance3D` for repeated visuals (set `visible = false` when `visible_instance_count == 0`), keep `Builda` node `PROCESS_MODE_ALWAYS` while pausing `get_tree().paused = true` when hidden/paused, and export with the release template.

### Unity WebGL

- Select the **Builda** WebGL template (`Assets/WebGLTemplates/Builda/`), which includes built-in `?dpr=N` handling and `<script src="builda-sdk.js"></script>`.
- Enable **Managed Stripping Level = High** and **Strip Engine Code**; use Brotli/Gzip with **Decompression Fallback** checked (see `./md_unity_webgl.md`).
- Keep `Maximum Memory Size ≤ 1 GiB` (prefer `256–512 MiB` for mobile compatibility); use LZ4 or uncompressed AssetBundles in `res/**`.
- Avoid per-frame allocations in `Update()` (LINQ, `string` concatenation, boxing, `Camera.main` lookups, uncached `GetComponent`); trim URP shadow cascades, MSAA, HDR, and fullscreen post-processing.

## 12. Measure-first diagnosis & before/after metrics comparison

Never optimize by guesswork — real mobile bottlenecks (such as minified CSS re-enabling `backdrop-filter`, masked SVG repaints on Mali, or empty instanced meshes) are rarely the first thing you suspect. Always capture a baseline **before** editing, change one variable at a time, and compare **before vs. after** under identical conditions.

### Step 1: Isolate the bottleneck cleanly

1. **Resolution A/B test (client GPU pixel vs CPU/DOM)**:
   - At the exact same camera angle and gameplay state, compare `?dpr=1`, `?dpr=2`, `?dpr=3`, and `?dpr=0` (or render scale `1.0 / 0.75 / 0.5`).
   - FPS jumps sharply when lowering resolution → **pixel/fill/MSAA bound** (Sections 3 & 5).
   - FPS barely moves → **CPU, JS/WASM, vertex, or HTML HUD raster bound** (hide HUD vs hide 3D scene groups one by one to isolate which side owns the frame time).
2. **Always test the production build on real devices (inside Builda App)**:
   - Dev servers skip CSS/JS minification, and desktop browsers hide mobile GPU raster costs and older system WebView V8 behavior.
   - Test on **at least two GPU families** (e.g. Qualcomm Adreno and ARM Mali) whenever possible.
   - Verify active computed styles (`getComputedStyle`) in combat/active states on the built bundle, not just in source CSS.
3. **Control for thermal throttling**:
   - Mobile CPUs often throttle within minutes of continuous play or while plugged into USB, slowing JS/WASM by 2–2.5×. Never compare absolute FPS recorded at different times — run **alternating before/after A/B rounds** (e.g. two 5–10 s rounds each) in the same thermal state, and re-check after 5–10 minutes of sustained play.
4. **Keep traces light and close with real gameplay**:
   - In Chrome DevTools **Performance** / Tracing, keep captures short (`≤ 60 s`) with focused categories (timeline + GPU) so tracing itself does not OOM/stall the WebView.
   - Synthetic micro-scripts isolate single factors, but always finish with a real hands-on combat/gameplay run (real play triggers edge-case UI animations like deny shakes, toasts, and SFX bursts that synthetic loops miss).

### Step 2: Metrics to compare before vs. after

#### Client metrics

| Metric | How to measure | What proves a real improvement |
| --- | --- | --- |
| Frame rate & pacing | Count `rAF` / `renderer.info.render.frame` over 5–10 s alternating A/B rounds; record average FPS, **P50 & P98 frame intervals**, and slow frames (`> 1.5×` target interval) | Higher sustained FPS **and** lower P98 / slow-frame count under the same thermal state (average FPS alone hides hitches) |
| GPU & HUD raster time | Chrome Tracing (`≤ 60 s`, timeline + `gpu`): sum `GPUTask` ms/s and UI rasterization (`EndRaster`) ms/s on Adreno and Mali | Significant drop in `GPUTask` ms/s and `EndRaster` ms/s during combat/button spam |
| CPU breakdown & shaders | Per-phase timers (`render`, animation/skeleton, AI, UI), draw call & triangle counts, `renderer.info.programs.length` after entering combat | Lower JS/WASM ms/frame; `programs.length` stays flat during first combat (no mid-fight shader compile spikes) |
| Memory stability | Chrome DevTools **Memory** heap snapshots + GPU resource count across 5–10 scene enter/exit cycles | Memory returns to baseline / plateaus instead of growing monotonically; zero `webglcontextlost` |
| Cold startup & bundle | Wall-clock time from launch to `Builda.runtime.ready()` and first playable frame in Builda App draft play; `unzip -l` on main zip | Smaller first bundle, no duplicated `res/**`/`audio/**`, `ready` fires well before the 30s watchdog |

#### Server (Room) & network metrics

| Metric | How to measure | What proves a real improvement |
| --- | --- | --- |
| Local Room Mock budgets | `GET /health` → `resource_diagnostics` and stderr `room_mock_resource_warning` across 20+ round-reset or player join/leave cycles | `has_warnings == false`; peak frame bytes (`≤ 65,535 B`), Host commands/callback (`≤ 256`), callback/per-second output (`< 1 MiB` / `< 4 MiB/s`), and per-user/Room bandwidth peaks drop clearly |
| Checkpoint & state growth | Periodic serialized checkpoint bytes in Mock + local checkpoint/restore round-trip test after 20+ cycles | Serialized checkpoint stays well below `4 MiB` and collection lengths return to baseline after resets/leaves |
| Online Room alerts & logs | `builda-online alerts --since 30m --limit 100 --json` and `builda-online logs <room-id>` after authorized online play | `ROOM_FUEL_WARNING`, `ROOM_CPU_WARNING`, `ROOM_BANDWIDTH_LIMITED`, `ROOM_MEMORY_LIMIT`, and `ROOM_EXECUTION_TIMEOUT` occurrences drop to 0 (or `observed` peaks drop safely below `limit`); log `dropped_events`/`dropped_bytes` stay at 0 |
| Network responsiveness | Online client network snapshot (`network_path_snapshot()` in Godot, `networkSnapshot()` in H5/Cocos, `NetworkSnapshot()` in Unity: RTT, jitter, degraded flag) + measured input-to-visible-result latency | Stable RTT/jitter without bandwidth-limit drops or reconnect loops |

### Step 3: Before / after comparison record template

Record your measurements in a small table (for example in the project's test notes or PR description) so both developers and agents can verify whether each change actually helped:

```markdown
- Build & environment: production build (commit/version), device + GPU (or online Room release), thermal state (cold / throttled), A/B alternating rounds
- Bottleneck side: Client (GPU / HUD raster / CPU / Memory) | Server (Room CPU / Memory / Bandwidth) | Network
- Change made: <single concrete optimization>

| Metric | Before (Round 1 / Round 2) | After (Round 1 / Round 2) | Verdict |
| --- | --- | --- | --- |
| Combat FPS / P98 frame interval | e.g. 22 / 24 FPS (P98 68 ms) | e.g. 54 / 56 FPS (P98 21 ms) | Improved |
| GPU / EndRaster ms/s (Mali) | e.g. 760 / 610 ms/s | e.g. 210 / 150 ms/s | Improved |
| Mock resource_diagnostics / Online alerts | e.g. 12 bandwidth warnings, peak 96 KB/s | e.g. 0 warnings, peak 18 KB/s | Cleared |
```

If a change produces no measurable win (or regresses tail latency / readability), **revert it** rather than keeping dead complexity.
