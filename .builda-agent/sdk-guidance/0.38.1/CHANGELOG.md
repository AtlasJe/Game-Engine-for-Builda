# Builda SDK Changelog

For game makers: what each public SDK version adds and which changes require game code changes. One version number covers
everything released in that version: the base SDK (HTML5 / Godot / Unity and the runtime), the integration Skill, and the Builda Online multiplayer deliverables.

Projects pin their version in `.builda-agent/sdk-version` and are never upgraded automatically; only running `builda sdk upgrade` moves to the latest version.
Before upgrading, read every section between the current version and the target version, especially "Heads-up".

Each version starts with a one-sentence `Summary:` and `Upgrade: required | recommended | optional`, followed by sections
named Heads-up / Added / Changed / Fixed / Deprecated / Removed / Security / Multiplayer SDK versions. The Chinese edition is
[CHANGELOG.zh.md](CHANGELOG.zh.md) (one-sentence `摘要：` from 0.29.1 on, plus the same sections and items for every version since 0.8.15). Both are published together with the
machine-readable `changelog.json` next to this file.

Maintenance convention: follow `docs/changelog.md`. When bumping the root `VERSION`, add a section for that version at the very top; `go test ./...` and
`go run ./cmd/changelog check` check the format, the upgrade level and that the first section's "Multiplayer SDK versions" table matches the versions of the
multiplayer packages in the repository. Version numbers that were never publicly released do not get their own section;
their content is merged into the next public version. This file is written in English; keep CHANGELOG.zh.md in sync.

## 0.38.1 - 2026-12-04

Summary: Fixed builda-online pre-deploy checks rejecting valid TypeScript Room declarations such as inline state types.
Upgrade: recommended

### Fixed

- `builda-online` Skill 0.59.3 pre-deploy checks now accept valid TypeScript Room declarations including inline state types, nested generics, generic Room classes, and anonymous default exports, with clearer hints when no Room class is found.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.59.3 |
| Godot client | 0.28.2 |
| H5 client | 0.26.2 |
| Cocos client | 0.19.2 |
| Unity client | 0.27.2 |
| TypeScript Room SDK | 0.28.1 |
| Rust Room SDK | 0.27.0 |
| TypeScript Room Mock | 0.21.0 |
| Rust Room Mock | 0.20.0 |

## 0.38.0 - 2026-12-04

Summary: Named-faction matches and reconnect recovery now preserve explicit choices and the original Room identity.
Upgrade: required

### Heads-up

- For a faction `matchKey` that allows Parties, set `partyFactionPolicy` to `same_faction` or `mixed`; configuration checks and deployment now reject a missing policy instead of silently choosing one.
- Games using multiplayer matchmaking must upgrade the client SDK, rebuild, and upload the game to receive the reconnect fix. Existing published bundles keep their pinned SDK.

### Added

- Pool and RankPool matches support named factions with different seat counts. Each solo player selects a faction; a whole Party can enter on one Ticket when its matchKey explicitly chooses `same_faction` or `mixed`. The Party leader submits the current member snapshot and each member's faction; RankPool also requires every member's score. Selection is explicit and is never silently assigned or changed. All four client SDKs and the builda-online Skill document the flow.

### Fixed

- H5, Cocos, Godot, and Unity keep the latest connection epoch when retrying the same match Ticket after an initial connection failure, while isolating different Tickets and Room generations.
- H5, Cocos, and Unity retain the original Room handle across failed automatic reconnect attempts, so leaving after recovery works without replacing the handle. Pending leave requests keep their retry state.
- Godot can leave during automatic reconnect backoff using the retained membership proof and stops reconnecting once leave starts.
- Local TypeScript and Rust Room Mocks support solo faction matching and explicitly report that Party Admission is not simulated (`LOCAL_PLATFORM_API_NOT_SIMULATED`).

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.59.2 |
| Godot client | 0.28.2 |
| H5 client | 0.26.2 |
| Cocos client | 0.19.2 |
| Unity client | 0.27.2 |
| TypeScript Room SDK | 0.28.1 |
| Rust Room SDK | 0.27.0 |
| TypeScript Room Mock | 0.21.0 |
| Rust Room Mock | 0.20.0 |

## 0.37.4 - 2026-12-03

Summary: Web dev SDK now reads live host safe-area insets, capsule menu rect, language, and App version when previewed inside the Builda App.
Upgrade: recommended

### Fixed

- Fixed the Web dev SDK returning placeholder safe-area insets, capsule menu rect, language, and App version during in-App preview: `Builda.runtime.safeArea()`, `capsuleMenuRect()`, `language()`, `appVersion()`, and `appVersionAtLeast()` now read live host values on every call (reflecting orientation and language changes), while keeping URL mock parameter overrides and default browser mock behavior unchanged when no host is present.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.58.2 |
| Godot client | 0.27.2 |
| H5 client | 0.25.1 |
| Cocos client | 0.18.2 |
| Unity client | 0.26.2 |
| TypeScript Room SDK | 0.28.1 |
| Rust Room SDK | 0.27.0 |
| TypeScript Room Mock | 0.20.1 |
| Rust Room Mock | 0.19.0 |

## 0.37.3 - 2026-12-03

Summary: Fix TypeScript Room binary payloads, snapshots, and stored byte values so instanceof Uint8Array is consistent locally and online, and update the binary reading guide.
Upgrade: recommended

### Heads-up

- Existing TypeScript Rooms deployed before this runtime update continue to run as-is; rebuild and redeploy your Room to take effect.

### Fixed

- `@cysj/room` 0.28.1 and `@cysj/room-mock` 0.20.1 ensure message payloads, checkpoint snapshot data, and Player Data / Cloud State byte values are standard `Uint8Array` instances (`instanceof Uint8Array` is `true` consistently locally and online).
- `builda-online` Skill 0.58.2 updates the TypeScript Room and payload guides with safe binary reading conventions (`DataView` with `byteOffset` / `byteLength` and bounded validation).

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.58.2 |
| Godot client | 0.27.2 |
| H5 client | 0.25.1 |
| Cocos client | 0.18.2 |
| Unity client | 0.26.2 |
| TypeScript Room SDK | 0.28.1 |
| Rust Room SDK | 0.27.0 |
| TypeScript Room Mock | 0.20.1 |
| Rust Room Mock | 0.19.0 |

## 0.37.1 - 2026-12-03

Summary: Clarified Builda Online cloud-save behavior on player leave, empty-room closure, and rejoin.
Upgrade: optional

### Fixed

- Updated `builda-online` Skill (`0.58.1`) cloud-state leave and rejoin guidance to match online behavior: normal empty-room closure after the last human player leaves makes a best-effort bounded (~5s) background drain for unsent ordinary writes (not covering explicit Room closes such as `disconnect("game_completed")`, in-progress payment fulfillment, unready snapshots, crashes, runtime errors, forced stops, or migrations), critical saves should still wait for `cloudFlush` `applied` before closing, and rejoining a still-running Room reloads or refreshes an authoritative snapshot before overwriting existing keys.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.58.1 |
| Godot client | 0.27.2 |
| H5 client | 0.25.1 |
| Cocos client | 0.18.2 |
| Unity client | 0.26.2 |
| TypeScript Room SDK | 0.28.0 |
| Rust Room SDK | 0.27.0 |
| TypeScript Room Mock | 0.20.0 |
| Rust Room Mock | 0.19.0 |

## 0.37.0 - 2026-12-02

Summary: Rust Rooms run locally without an async runtime, and the Rust Room SDK builds cleanly.
Upgrade: recommended

### Added

- The Rust Room Mock adds `cysj_room_mock::run_from_env_blocking::<GameRoom>()` for a plain `fn main`, so Rust Room projects need no
  async runtime dependency; the template and example `local` binaries use it and drop `tokio`.
- The builda-online Skill documents the Rust Room project layout accepted by the online build (workspace root, `Cargo.lock`, where the
  SDK and Mock path dependencies may point) and a step-by-step TypeScript-to-Rust Room switch, plus the Mock `--bind` / `--port` options.
- The builda-online Skill states the exact `serde` / `serde_json` versions a Rust Room declares (1.0.228 / 1.0.149) and the
  versions its `Cargo.lock` must pin (1.0.229 / 1.0.151); dependency features are not restricted.

### Fixed

- `builda-online` uses the same game binding as the project's Builda toolchain (it asks `builda auth status`), so it always deploys to
  the game the toolchain publishes.
- `cysj-room-sdk` 0.27.0 builds without compiler warnings, and `export_room!` now emits the Component exports only for `wasm32`
  targets, so native `cargo build` / `cargo test` of a Room crate links without a user `cfg` around the macro.
- Corrected the Rust Room SDK README (no template path that is absent from installed projects; the Mock runs several Rooms).
- Corrected the builda-online Skill's Room end-of-game guidance: the platform closes a Room right after the last human's final
  `onLeave`, so settlement, saving and reporting must finish by then instead of in a later `onTick`.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.58.0 |
| Godot client | 0.27.2 |
| H5 client | 0.25.1 |
| Cocos client | 0.18.2 |
| Unity client | 0.26.2 |
| TypeScript Room SDK | 0.28.0 |
| Rust Room SDK | 0.27.0 |
| TypeScript Room Mock | 0.20.0 |
| Rust Room Mock | 0.19.0 |

## 0.36.5 - 2026-12-02

Summary: The runtime SDK and multiplayer tools now recognize additional test environments; released games and production behavior are unchanged.
Upgrade: optional

### Changed

- The runtime SDK, the four multiplayer client SDKs and the multiplayer deployment tool now recognize additional test environments. Production endpoints are never overridden, and no game code changes are needed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.57.3 |
| Godot client | 0.27.2 |
| H5 client | 0.25.1 |
| Cocos client | 0.18.2 |
| Unity client | 0.26.2 |
| TypeScript Room SDK | 0.26.2 |
| Rust Room SDK | 0.26.2 |
| TypeScript Room Mock | 0.19.5 |
| Rust Room Mock | 0.18.4 |

## 0.36.4 - 2026-12-01

Summary: Multiplayer Rooms get bounded leaderboards and lists that drop their lowest entries when full, and the guides and local Mocks now match how onTick timing keeps up with real time.
Upgrade: recommended

### Heads-up

- Opening an existing `sortedIndex` namespace with `boundedIndex` keeps its data, but the first bounded write permanently deletes every member beyond `maxEntries`. Read "Moving an existing index" in the Game Data guide first; a waiting list that must not lose anyone should not become a bounded index.
- Rooms built with this version need the platform to support Room Contract `0.19.0`. Rooms already deployed keep running unchanged.

### Added

- TypeScript Room SDK `0.26.2` and Rust Room SDK `0.26.2`: `gameData.boundedIndex(ns, { keep, maxEntries, period })` / `game_data.bounded_index(ns, IndexPolicy { .. })`. `submit` keeps each member's best score (leaderboards); `setScore` always updates an existing member (lists, scored by time). Once the index is full, a new member gets in only if it beats the last kept score and the worst one is pushed out; otherwise the write returns `retained: false`. `period` (`day`, `week` or `month`, UTC+8) empties the index at each boundary, and `clear` empties it at once.
- Each bounded write returns `evicted` (the members it pushed out, worst first, at most 100) and `cutoff` (the worst score still kept). Online, push-outs and dropped list entries are recorded as warn-level `gamedata.index_put` platform events.
- `capabilities().boundedIndex.maxEntriesLimit` (TypeScript) and `bounded_index_limits` (Rust) report the largest `maxEntries` the platform accepts (10,000 by default).
- TypeScript Room Mock `0.19.5` and Rust Room Mock `0.18.4` run bounded indexes with the online rules, enforce the platform's member id, namespace and index size limits, and warn when members are pushed out or a list drops a new entry.
- `builda-online` Skill `0.57.2`: the Game Data guide covers leaderboards, period boards, lists and moving an existing index. `builda-online check --room-source` and `deploy` warn when one namespace (a string literal or a string constant) is opened with both `sortedIndex` and `boundedIndex`.

### Changed

- `sortedIndex(ns)` / `sorted_index(ns)` is unchanged and kept for existing code. Both Mocks now refuse its new members at the platform's per-index limit (10,000 by default), and its `index_members` error explains the options.
- The Room guides now spell out `onTick(deltaMs)` / `on_tick(delta_ms)` timing. Over time the sum of `deltaMs` keeps up with real time; at non-integer tick rates
  it alternates (60 Hz passes 16, 17, 17 and adds up to exactly 1000 per second). When the server falls behind, missed ticks are made up with the normal step, so
  `onTick` can run several times in quick succession, up to about twice the nominal count within one second. Lag beyond about 1 second, ticks skipped because a
  Room's own callbacks exceeded their CPU budget, and time while a Room is paused, migrated or recovered are not made up. Advance timers by adding `deltaMs`,
  not by counting calls, and keep per-tick output well under the per-second output limits.

### Fixed

- TypeScript Room Mock `0.19.5` and Rust Room Mock `0.18.4` now pass the same `deltaMs` sequence as online (60 Hz: 16, 17, 17 instead of always 17 or always
  16), keep the sum in step with real time and make up missed ticks the same way, so local tests see online tick timing.

### Security

- The TypeScript Room Mock (`0.19.5`) updates its `ws` dependency to 8.23.0, fixing a known memory-exhaustion issue in local testing.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.57.2 |
| Godot client | 0.27.1 |
| H5 client | 0.25.0 |
| Cocos client | 0.18.1 |
| Unity client | 0.26.1 |
| TypeScript Room SDK | 0.26.2 |
| Rust Room SDK | 0.26.2 |
| TypeScript Room Mock | 0.19.5 |
| Rust Room Mock | 0.18.4 |

## 0.34.5 - 2026-12-01

Summary: The multiplayer deployment tool adds account check capabilities and fixes deployment authorization issues in some project setups.
Upgrade: recommended

### Added

- Added account check capabilities to the multiplayer deployment tool to help verify authorization status.

### Fixed

- Fixed multiplayer deployment authorization issues across certain project directories and configurations, and improved authorization failure messages.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.55.4 |
| Godot client | 0.27.1 |
| H5 client | 0.25.0 |
| Cocos client | 0.18.1 |
| Unity client | 0.26.1 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.18.0 |
| Rust Room Mock | 0.17.0 |

## 0.34.2 - 2026-11-30

Summary: Multiplayer client SDKs now expose subdivided error details, stable reconnect timeout codes, and redacted diagnostic exports for faster troubleshooting.
Upgrade: recommended

### Heads-up

- Numeric-only Gateway error codes (`2003`, `2002`, `2001`, `1002`) now normalize to their string equivalents (`CLIENT_SERVER_VERSION_UNSUPPORTED`, `UPSTREAM_UNAVAILABLE`, `AUTH_REQUIRED`, `INVALID_MESSAGE`). If your game compares `error.code` / `error_code` against deprecated numeric constants or `'2003'`/`'2002'` strings, update those branches to the new string constants.

### Added

- All four multiplayer client SDKs (H5, Cocos, Godot, Unity) now expose string error code constants `CLIENT_SERVER_VERSION_UNSUPPORTED`, `UPSTREAM_UNAVAILABLE`, and `ROOM_RECONNECT_TIMEOUT`, and surface optional server diagnostic fields (`auth_reason`, `busy_kind`, `conflict_reason`, `retry_after_millis`, `trace_id`, `error_kind`, `upstream_status_code`) plus session `connection_id` and `auth_trace_id`.
- All four client SDKs now include a 64-entry redacted diagnostic ring buffer and export APIs (`exportDiagnostics` / `exportDiagnosticsJson`, `export_diagnostics` / `export_diagnostics_json`, `ExportDiagnostics` / `ExportDiagnosticsJson`) alongside `lastRoomFailure` / `last_room_failure` / `LastRoomFailure`, automatically stripping tokens, URLs, and SDP/ICE credentials.
- Both local Room Mocks (TypeScript `0.18.0`, Rust `0.17.0`) now return `busy_kind`, `retry_after_millis`, `auth_reason`, `connection_id`, and `trace_id` on matching/auth flows and provide programmatic fault injection for automated error-path tests.

### Changed

- Room reconnect timeouts now carry the stable error code `ROOM_RECONNECT_TIMEOUT` and retain the last reconnect failure code without breaking existing two-argument Godot `match_closed` or Unity `RoomClosed` callbacks.
- Updated `builda-online` (`0.55.2`) and `builda-online-diagnostics` (`0.5.6`) Skills with subdivided auth/busy/reconnect-timeout error handling and redacted client diagnostic bundle collection guidance.

### Fixed

- Normalized numeric-only `2003` and `2002` Gateway error payloads across H5, Cocos, Godot, and Unity, fixed recoverable upstream error checks for `UPSTREAM_UNAVAILABLE`, and ensured `AUTH_REQUIRED` and `CLIENT_SERVER_VERSION_UNSUPPORTED` fail fast instead of retrying.
- Fixed Godot Gateway push error handling so string `error_code` and diagnostic sub-fields are preserved on push errors rather than falling back to numeric codes only.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.55.2 |
| Godot client | 0.27.1 |
| H5 client | 0.25.0 |
| Cocos client | 0.18.1 |
| Unity client | 0.26.1 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.18.0 |
| Rust Room Mock | 0.17.0 |

## 0.33.8 - 2026-11-27

Summary: `builda-online check` and `deploy` now validate Rust Cargo workspaces locally before upload, catching missing `[workspace]` and other sandbox requirements early with clear fix steps.
Upgrade: recommended

### Changed

- Updated the Rust Room reference guide to state explicitly that the root `Cargo.toml` must keep the `[workspace]` table from line 10 of the official template.

### Fixed

- `builda-online check --room-source` and `builda-online deploy` now validate Rust Room Cargo workspaces before authorization and upload—including the root `[workspace]` table, sibling `Cargo.lock`, `[lib] cdylib`, `cysj-room-sdk` dependency, and workspace boundaries—pointing directly to the official template when `[workspace]` is missing instead of failing later in the build sandbox.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.54.12 |
| Godot client | 0.26.6 |
| H5 client | 0.24.6 |
| Cocos client | 0.17.6 |
| Unity client | 0.25.7 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.6 |
| Rust Room Mock | 0.16.7 |

## 0.33.7 - 2026-11-26

Summary: `builda-online deploy` and its log commands now find the Builda authorization of a project that uses its own account (`builda auth --project`).
Upgrade: recommended

### Fixed

- After `builda auth --project`, `builda-online deploy`, `logs` and `alerts` read the grant from that project's own credential store instead of the shared one, so they no longer report a missing grant or act with the shared account. Projects on the shared account are unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.54.11 |
| Godot client | 0.26.6 |
| H5 client | 0.24.6 |
| Cocos client | 0.17.6 |
| Unity client | 0.25.7 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.6 |
| Rust Room Mock | 0.16.7 |

## 0.33.6 - 2026-11-26

Summary: Builda Online guides explain the separate control and gameplay WebSockets, and the H5 and Cocos examples check for WebSocket support.
Upgrade: optional

### Changed

- The Online onboarding, API and troubleshooting guides explain Room WSS, entry confirmation, reconnect, and the upgrade path for older clients.

### Fixed

- The H5 and Cocos samples check for browser WebSocket support before connecting, so a browser without WebRTC can still use the Room WSS path.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.54.10 |
| Godot client | 0.26.6 |
| H5 client | 0.24.6 |
| Cocos client | 0.17.6 |
| Unity client | 0.25.7 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.6 |
| Rust Room Mock | 0.16.7 |
| builda-online-diagnostics Skill | 0.5.5 |

## 0.33.5 - 2026-11-26

Summary: `builda-online deploy` now explains network and proxy interruptions, says what the interrupted run changed, and suggests a direct connection or a proxy bypass.
Upgrade: recommended

### Changed

- The builda-online Skill's deployment guide explains `ONLINE_DEPLOY_NETWORK_INTERRUPTED`: retry the same deploy at most once, ask the user before changing any proxy setting, and use `NO_PROXY` only for that one command.

### Fixed

- `builda-online deploy` no longer crashes with a Python traceback when a connection is reset, aborted (including Windows error 10053), closed without a response, cut off by an SSL EOF or timed out. These failures, and an HTML or empty HTTP 502/503/504 page from a proxy or the service entry, are reported as `ONLINE_DEPLOY_NETWORK_INTERRUPTED` with the failed stage and host.
- The error now states what the interrupted run changed (nothing before the build succeeds, or how many matchmaking configuration updates went through before the release could be activated) and that deploying again is safe; an HTTP 5xx error from the service itself keeps its own message and gets the same state, without proxy advice. When an environment or system proxy is detected, it suggests a one-run direct connection with `NO_PROXY` or adding the deployment hosts to the proxy bypass (DIRECT) list, naming every host the deployment uses; when a VPN/TUN fake IP is detected, it suggests DIRECT rules for those hosts or turning TUN off. Proxy credentials are never printed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.54.9 |
| Godot client | 0.26.5 |
| H5 client | 0.24.5 |
| Cocos client | 0.17.5 |
| Unity client | 0.25.6 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.6 |
| Rust Room Mock | 0.16.7 |

## 0.33.4 - 2026-11-26

Summary: The Game Data guide now counts object keys in the Room cost, and the local Room Mocks no longer hang Game Data calls when several Rooms run at once.
Upgrade: recommended

### Heads-up

- Object keys count toward the Room cost exactly like values (128 each). A map keyed by entity ID, such as `{"l1042":{"price":120,"seller":"r99"}, ...}`, costs about 850 per entry and reaches the 1 MiB Room cost at roughly 1,200 entries while its stored JSON is only about 44 KiB. Re-check any capacity estimate you made from the earlier "about 8,000 JSON values" figure.
- Game-minute handlers registered in `configureGameLifecycle` now actually run in the local TypeScript Room Mock, at the next UTC boundary of their period. Local tests that register a handler may now see its writes and broadcasts; keep handlers idempotent.

### Changed

- The Game Data guide and the multiplayer plan capacity item (`builda-online` Skill `0.54.8`) state that the Room cost charges 128 per JSON value and per object key (about 8,000 tokens per object), with a worked example; online, the Builda backend and both Mocks already computed it this way.
- The TypeScript Room Mock (`@cysj/room-mock` `0.17.6`) now dispatches game-minute lifecycle events locally: one schedule per Mock process shared by all Rooms, rounds on UTC 1/2/5/10-minute boundaries, each round claimed by one Room, `latest` merges a backlog, `each` runs rounds in order, failed rounds are offered again and completed rounds are not. The Rust Room Mock does not dispatch them yet; local-testing docs say so.

### Fixed

- Fixed both local Room Mocks (TypeScript `0.17.6`, Rust `0.16.7`) so Game Data calls in a second or later Room that runs at the same time always settle; before, whichever Room polled first took the other Rooms' completions and their calls never returned. Game Data itself stays shared between Rooms. The Rust Mock also now asks the Room to rescan instead of dropping a notification when its queue is full.
- Fixed `builda-online check --room-source` and `builda-online deploy` reporting a method parameter wrapped onto its own line (for example `run: number = 0,`) as a mutable Room field; the error now names the file and line. A Room source or `builda.online.json` that is not valid UTF-8 now fails with a clear message instead of a traceback.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.54.8 |
| Godot client | 0.26.5 |
| H5 client | 0.24.5 |
| Cocos client | 0.17.5 |
| Unity client | 0.25.6 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.6 |
| Rust Room Mock | 0.16.7 |

## 0.33.2 - 2026-11-25

Summary: Builda Online adds Game Data size limits and a market recipe against ever-growing objects, and the TS Room Mock now checks Player Data revisions like online.
Upgrade: recommended

### Heads-up

- A Game Data object that grows with players, listings, trades or time eventually exceeds the online limits and becomes unreadable in every Room that uses it. If your Room keeps a market, mailbox, history or pending list in one fixed key, split it into one object per entity before it grows.

### Added

- The Game Data guide documents both online object limits: the stored limit `capabilities().limits.objectJsonMaxBytes` (256 KiB) and the Room cost limit (1 MiB; about 8,000 JSON values per object), with a 32 KiB design target.
- A complete market recipe in TypeScript and Rust: one object per listing, a sorted price index, a trade phase (`reserved`, `debited`, `credited`) stored on the listing, no self-purchase, coins moved in each player's own Player Data with separate debit and credit guards, cancellation, and bounded cleanup that also re-indexes open listings.
- `builda-online check --room-source` and `builda-online deploy` run a heuristic scan and warn about Game Data objects written under one fixed key whose value is appended to; the warning never blocks.

### Changed

- The multiplayer plan confirmation now includes a Game Data capacity item: maximum entries, entry size, what bounds them and when they are cleaned up, for every key.
- Both local Room Mocks reject objects above the online limits with `capacity_exceeded` the way online does (above the Room cost limit a write is refused when it starts with no reason, an `update` whose result is above it fails as `callback_failed`, and above the stored limit the reason is `object_limit_exceeded`), and print one `game_data_object_large` warning per key above half of either hard limit (128 KiB stored JSON or 524,288 Room cost).
- Updated Builda Online Player Data contract and reference docs (`builda-online` Skill `0.54.6`) to document single-key CAS (`set`/`delete` vs `increment`), cross-Room handoff and when a rejoin reloads the cache, the lack of cross-`roleId` atomic transactions (recommending Game Data trade objects instead of `doOrder`/`fulfill`), timeout/crash business idempotency, legacy `privateKV` migration, and `cloudLoadSnapshot` vs `Room.playerData` boundaries.

### Fixed

- Fixed TypeScript Room Mock (`@cysj/room-mock` `0.17.5`) missing `baseValueRevision` conflict checks on `cloudEnqueue` `set` and `delete`. Each Room's base revision now comes from the snapshot loaded when a player joins, which can still be loading during `onJoin` (usually ready for players matched into the Room when it starts, not for players joining a running Room; while it is not ready, overwriting an existing key conflicts online too, so overwrite existing keys only after `cloudLoadSnapshot` completes for that player or once `cloudReadCurrent` no longer returns `not-ready`) and is dropped after a settled leave; and a write whose key another Room or `Room.playerData` changed since then fails with `version-conflict` without clobbering stored values until re-read, matching online single-key CAS semantics; a second queued write on the same key keeps the first one's base; flush barriers are scoped per Room and return accurate `appliedValueRevision`, and snapshots preserve tombstone revisions.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.54.6 |
| Godot client | 0.26.5 |
| H5 client | 0.24.5 |
| Cocos client | 0.17.5 |
| Unity client | 0.25.6 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.5 |
| Rust Room Mock | 0.16.3 |

## 0.32.4 - 2026-11-25

Summary: The SDK guidance no longer includes the first-launch privacy consent pattern; the ready-first startup rules are unchanged and no game code changes are required.
Upgrade: optional

### Changed

- Removed the recommended first-launch privacy consent pattern (added in 0.29.3) and its HTML5 and Godot examples from the integration Skill, the SDK docs and the developer guide. The startup rules stay the same: call `Builda.runtime.ready()` first, the App loading screen covers the game until ready, and a game that never calls the host within 30 seconds after page load is closed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.3 |
| Godot client | 0.26.5 |
| H5 client | 0.24.5 |
| Cocos client | 0.17.5 |
| Unity client | 0.25.6 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.32.3 - 2026-11-24

Summary: Runtime and multiplayer client SDKs now support host-configured test endpoints; production behavior is unchanged and no game code changes are required.
Upgrade: optional

### Changed

- The runtime SDK (`builda-sdk.js`) and Builda Online client SDKs (Godot `0.26.5`, H5 `0.24.5`, Cocos `0.17.5`, Unity `0.25.6`) now honor host-provided test endpoint overrides when running against the test environment; production endpoints are never overridden.
- Updated the `builda-online` deployment CLI (`builda-online` Skill `0.53.3`) to follow project test environment configuration in `.builda-agent/publish.env` while keeping production fail-closed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.3 |
| Godot client | 0.26.5 |
| H5 client | 0.24.5 |
| Cocos client | 0.17.5 |
| Unity client | 0.25.6 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.32.2 - 2026-11-20

Summary: Chinese changelog for every version since 0.8.15 now ships with the SDK; no game code changes.
Upgrade: optional

### Added

- `CHANGELOG.zh.md`, a Chinese edition of this changelog covering every public version since 0.8.15, is now published next to `CHANGELOG.md`. Its items match the English edition one to one.

### Changed

- `changelog.json` now carries the Chinese summary and items of each version, so Builda can show the update log and send update notifications in the creator's language (English by default).
- `go run ./cmd/changelog check` prints a preview of the update notification (level, title and items in both languages) that must be confirmed with the developer before a version is released.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.2 |
| Godot client | 0.26.4 |
| H5 client | 0.24.4 |
| Cocos client | 0.17.4 |
| Unity client | 0.25.5 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.32.1 - 2026-11-20

### Added

- Added a comprehensive client & server end-to-end performance guide (`md_sdk_perf.md`, incorporating dynamic DPR from `md_mobile_perf.md`): covers mobile WebView rendering and HTML/CSS HUD overlay pitfalls (Mali GPU rasterization, `backdrop-filter`, masked SVG icons, `will-change` churn, HUD write throttling), Three.js / WebGL / Godot / Unity optimization (including `Matrix4.prototype.toArray` fast path, hiding empty instanced meshes, shader precompilation, frame pacing, `playSFX` coalescing), and a dedicated server-side Room performance section.

### Changed

- Updated Builda Online guidance (`builda-online` Skill `0.53.2`) to recommend Rust by default for all new Rooms (including H5, keeping TypeScript available as an explicit alternative for lightweight H5 code reuse), document the lightweight single-threaded Actor (Durable-Object-style) Room mental model, and clarify client-simulated physics with server plausibility validation and authoritative settlement for real-time 3D/action/FPS games. Existing Rooms and explicit language choices are preserved.
- Corrected the Builda Online per-user bandwidth base rate in the user docs and `payload-optimization.md` to the enforced 20 KB/s upstream and 80 KB/s downstream (previously listed as 10 / 30 KB/s); limits themselves are unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.2 |
| Godot client | 0.26.4 |
| H5 client | 0.24.4 |
| Cocos client | 0.17.4 |
| Unity client | 0.25.5 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.29.4 - 2026-11-18

### Fixed

- Fixed Godot 4.7+ Web export compatibility for `JavaScriptBridge.eval(..., true)` boolean return values, which Godot 4.7 Web may return as integer `1`/`0` instead of `bool`. Base `addons/builda/builda.gd` event subscription (`app_visibility_changed`, `pause_panel_changed`) and `runtime_app_version_at_least()`, as well as Online Godot client host Room notifications, launch invites (`take_room_invite_async`), and Room chat groups (`join_chat_group_async`, `quit_chat_group_async`, `received_chat_message`) now accept both `bool` and `int`.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.1 |
| Godot client | 0.26.4 |
| H5 client | 0.24.4 |
| Cocos client | 0.17.4 |
| Unity client | 0.25.5 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.29.3 - 2026-11-18

### Fixed

- Clarified startup guidance for the Builda App. `runtime.ready()` is only a liveness handshake: it does not access the network, fetch identity or tokens, or report analytics. The App's native loading screen covers the game and blocks touches until ready arrives, and a game that never calls the host within 30 seconds after the page finishes loading is closed. The local mock has no loading screen and only warns, so mock success does not prove device startup works.
- Added a recommended first-launch privacy consent pattern (HTML5 and Godot examples): call ready first, show the consent dialog after it, and call no data API until the player agrees. No SDK code changed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.1 |
| Godot client | 0.26.3 |
| H5 client | 0.24.4 |
| Cocos client | 0.17.4 |
| Unity client | 0.25.5 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.29.2 - 2026-11-17

Summary: Multiplayer games measure latency to nearby clusters and reconnect more reliably; Unity WebGL sign-in and Chrome 80 support are fixed.
Upgrade: recommended

### Added

- Discover reachable multiplayer clusters and measure their latency automatically. Room network status reports current RTT, jitter, region and cluster ID on Godot, H5, Cocos and Unity; games may show a small latency display.
- Keep bounded direct Room reconnects during temporary control-link outages while preserving authentication pipelining, early WebSocket connection and join-wait cleanup.

### Fixed

- Unity installs the networking module needed for cluster latency probes in minimal player projects.
- Unity WebGL authentication uses platform-safe completion signals. Authentication waits remain cancellable without starting a queued request's response timeout early; native scheduling is unchanged.
- Keep Chrome 80 as the minimum supported browser. Compatibility checks reject unguarded newer APIs, including Intl.DisplayNames, while retaining ES2020 client compilation.
- Integrate multi-cluster clients with developer game events and local Mock config-table fixes.

### Changed

- Every release also publishes `changelog.json`, a machine-readable copy of this changelog with a one-sentence summary and an upgrade level per version. Builda shows it on the website SDK page and uses it for update notifications.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.1 |
| Godot client | 0.26.3 |
| H5 client | 0.24.4 |
| Cocos client | 0.17.4 |
| Unity client | 0.25.5 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.2 |
| TypeScript Room Mock | 0.17.3 |
| Rust Room Mock | 0.16.1 |

## 0.28.2 - 2026-11-16

### Fixed

- Builda Online H5 client 0.20.2 and Cocos client 0.13.2 now run on Android System WebView / Chrome 80 and later. Since H5 client 0.18.0 / Cocos client 0.11.0 the shipped SDK JavaScript used logical assignment operators (`??=`, `||=`) that need Chrome 85; on older WebViews the whole SDK file failed to parse and the game stayed on a black or loading screen. No API or behavior change.
- The `builda dev` page footer no longer relies on `replaceChildren`, so the local dev page also works in Chrome 80-85.
- Every SDK release is now checked to run on Chrome 81 or later before it is published.

### Heads-up

- Multiplayer H5 and Cocos games built with an affected client must upgrade (`builda sdk upgrade`), rebuild and re-upload to reach players on Chrome 80-84. Until then, keep `minChromeMajor` at 85 or higher so those players see the "engine version too old" notice instead of a black screen.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.2 |
| Cocos client | 0.13.2 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.17.2 |
| Rust Room Mock | 0.16.0 |

## 0.28.1 - 2026-11-16

### Added

- `Builda.logEvent(name, message, attributes?, level?)` and `Builda.trackEvent(name, attributes?)`, with Godot `log_event` / `track_event` and Unity `LogEvent` / `TrackEvent` wrappers. Games can now send diagnostic logs and behavior events (clicks, purchases, level results, tutorial steps) from real players; authors read them with `builda diagnostics game-events` (logs, grouped counts with distinct players, and funnels). Reading the data requires Builda CLI v0.4.142 or later (v0.4.142 included). See the new `md_sdk_events.md` guidance.
- `logEvent` folds identical logs (same name, level, message and attributes) within 1 second of the first one into a single record that carries `repeat_count`; authors see how often it happened (`occurrences`) instead of losing the repeats. The first call resolves `{accepted: true, delivery: "queued"}`, the folded ones `delivery: "merged"`, and the record is sent when that 1-second window ends (or earlier when the App goes to the background, on `runtime.quit()` or when the page closes).
- Per-client budget: a burst of 60 events refilled at 3 events per second; folded logs cost nothing. Over-budget calls and events the App refuses resolve `{accepted: false, delivery: "dropped", reason: "rate_limited" | "host_rejected"}` instead of failing; the SDK reports these counts to the author once a minute (read them with `builda diagnostics game-events delivery`).
- Logging cannot hurt the game: calls beyond 200 per second are discarded before any validation work, and logging never throws or leaves a rejected promise.

### Heads-up

- Requires Builda App v1.87.2 or later (v1.87.2 included). On older Apps the calls are safe no-ops (see below).
- Optional and backward compatible: no existing game code needs to change. Success only means the host queued the event, never cloud delivery. Older Builda Apps (or sessions whose host does not advertise game-events support) return `UNSUPPORTED_CMD` locally without sending anything or prompting an upgrade; the `builda dev` mock returns `local_mock`. Do not block gameplay on these results, and never show `accepted: false` to players.
- Event names starting with `builda.` are reserved for platform reports and return `BAD_PARAMS`.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.17.2 |
| Rust Room Mock | 0.16.0 |

## 0.26.8 - 2026-11-16

### Fixed

- TypeScript Room Mock: config tables declared in the Scenario `mock_config_tables` work again. Since 0.25.1, `this.config.read()` in the local Mock always returned `unavailable`, so features driven by online config tables could not be tested locally. Each Room now gets the tables like online: the first read of a table returns `pending`, later reads return `ready`. The Rust Room Mock was not affected.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.17.2 |
| Rust Room Mock | 0.16.0 |

## 0.26.7 - 2026-11-16

### Changed

- `getRoleInfo()` now returns the platform default avatar in `userImg` for players without a custom avatar, the same image `whoami()` returns, instead of an empty string. If your game checked `userImg === ""` to show its own placeholder, that player now shows the platform default avatar; no code change is required.

### Added

- New "Player avatars" section in `md_sdk_player.md`: how `whoami().avatar` and `getRoleInfo().userImg` differ (thumbnail vs original size), loading rules (plain GET without custom headers, `crossOrigin = "anonymous"` for Canvas/WebGL, decode PNG/JPEG/WebP by content), and runnable HTML5, Godot and Unity examples.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.17.0 |
| Rust Room Mock | 0.16.0 |

## 0.26.6 - 2026-11-13

### Added

- The official G coin icon now ships with the SDK for price UIs: Godot `res://addons/builda/icons/builda-gcoin.png` / `.svg`, H5 `.builda-agent/sdk/web/icons/builda-gcoin.png` / `.svg` (copy it into your own assets before building), Unity `Assets/Builda/Icons/builda-gcoin.png`. See "G coin icon" in `md_sdk_iap_ads.md` for usage.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.17.0 |
| Rust Room Mock | 0.16.0 |

## 0.26.5 - 2026-11-13

### Added

- Room-granted payments can now be tested locally end to end. An order paid on the `builda dev` mock payment panel with `Builda.iap.showPayPanel(saleId, { grantBy: "room" })` reaches Room `doOrder` / `do_order` in the local Room Mock as `allowed`, with `payId` equal to the paid `saleId`. Your Room's real product mapping (for example `payId === "coins_100"`) now works locally; before, the local Mock reported the order ID as `payId`, so product checks always failed. Replaying the same order still gives `already_delivered`, and another player cannot use it.

### Heads-up

- Keep treating `orderId` as opaque: do not parse it or read the product from it in game code. Real orders carry no product information; only Room `doOrder` returns the trusted `payId`.
- Both sides need this version: the Builda mock SDK served by `builda dev` and the local Room Mock (TypeScript Room Mock 0.17.0 / Rust Room Mock 0.16.0).

### Fixed

- TypeScript Room Mock: a successful `cloudEnqueue` is now saved even if the Room never calls `cloudFlush`, as online. Since 0.25.1 an empty Room is reclaimed about one second after the last player leaves, and player data written just before that (for example in `onLeave`) was never saved locally. `cloudFlush` is still the way to confirm a batch took effect. A write the Host rejects (for example `increment` on a non-int64 value) no longer blocks the writes queued after it.
- Rust Room Mock: an order delivered in one Room is no longer delivered again in another Room. Before, each Room kept its own copy of completed orders, so the same order could be granted twice when a lobby Room and a battle Room both handled it, in a later Room without `--data-dir`, or after a restart. Scenario `mock_economy.orders` is now read by the Rust Mock too.
- Both Room Mocks: `doOrder` / `do_order` now attributes an order like online: to the client whose callback calls it, delivered only while the owner is in the Room. Before, the Mocks used whichever player acted last, which could reject or misassign an order called from `onTick` or async work. Outside client callbacks, a first-seen order is attributed only in a one-player Room; otherwise it is rejected with a `room_mock_order_unattributed` warning, so call `doOrder` from the message handler that received the `orderId`.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.53.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.17.0 |
| Rust Room Mock | 0.16.0 |

## 0.25.2 - 2026-11-13

### Changed

- Payment docs now state the G-coin conversion in US dollars: $1 USD ≈ 100,000 G coins (previously given as 1 CNY ≈ 10000 G coins). The rate itself did not change; no game code changes are needed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.49.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.16.0 |
| Rust Room Mock | 0.15.0 |

## 0.25.1 - 2026-11-13

### Added

- The local Room Mocks now run several Rooms at once (default 64). Start them with `--online-config builda.online.json` to test the full Room flow locally: Room-mode matchmaking fills open Rooms of the same matchKey before creating new ones, `lockRoom`/`releaseRoom` really stop and resume new players, and private Rooms, waiting Tickets and Ticket cancel behave like online, with the same error codes.
- Pool and RankPool matchmaking runs locally: a Room forms only with a full roster, RankPool groups `rank_score` inside the `expansionStages` window and balances teams, Bots fill after `botPolicy.defaultFillAfterSeconds`, and all-member Confirm starts the Room only after every player entered; a player who never enters ends with `confirm_timeout` while the others return to the queue. The local Confirm window is at most 15 seconds.

### Heads-up

- Without `--online-config` the Mocks keep the old single-matchKey behavior, with one difference: a Room that called `lockRoom` no longer receives new players from automatic matchmaking; they get a new Room instead.
- With `--online-config`, Pool/RankPool Rooms get their roster from the local formation: team IDs are team indexes (`"0"`, `"1"`) as online instead of the Scenario actors' team IDs. Pool clients must queue and enter concurrently (wait-and-connect); entering one by one now waits for the other players.
- One local player can hold only one Seat at a time, as online. Players may start matchmaking while still in a Room (for example from a lobby Room into a battle), but entering the new Room before leaving the old one now gets `ROOM_ROLE_BINDING_BUSY`. Every matchmaking request gets its own Ticket ID.
- Rust: `MockOptions` has two new fields; build it with `..MockOptions::default()`.
- Like online, a matchmaking Ticket now turns `confirmed` after the join was answered, so its `confirmed` push arrives after the connect call returned the Room handle; game code must ignore it (see the Skill fix below). Joining a Room again with an old Ticket or handle after leaving it fails with `ROOM_PRESENCE_STALE` instead of silently re-entering.

### Fixed

- H5 and Cocos clients: a Room connection that fails while waiting for other players no longer leaves its 90-second wait timer running. Browsers were unaffected in practice; Node.js test processes no longer hang after such a failure.
- The Godot multiplayer example now bundles the current Godot client plugin (0.22.0) instead of an outdated 0.7.0 copy whose API did not match the example scripts. The example still carries only the Windows x86_64 WebRTC library; the client SDK package has every platform.
- The multiplayer Skill now states when a matchmaking Ticket is finished: once the connect call returns the Room handle, the Ticket is consumed. Clear it, ignore any later `confirmed` push for it, and when leaving only leave the Room. Game code that stored that late push and then tried to cancel or reconnect the Ticket on exit got a Room connect error (shown as `ROOM_UPSTREAM_ERROR`) after an otherwise successful leave.
- `builda-online install` now accepts projects pinned to an SDK alpha preview (`0.0.100` and above, installed with an explicit `builda sdk install <version>`). Other `0.x` pins below `0.5` still ask you to run `builda sdk upgrade` first.
- Rust Mock: every callback of a Room now runs on that Room's own thread, so Game Data operations, async tasks, managed queues and order callbacks started in one callback are always driven by later ticks.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.49.0 |
| Godot client | 0.22.0 |
| H5 client | 0.20.1 |
| Cocos client | 0.13.1 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.16.0 |
| Rust Room Mock | 0.15.0 |

## 0.21.12 - 2026-11-12

### Fixed

- The local test shell starts in the game's configured landscape or portrait orientation with CLI 0.4.138 or later. Missing or invalid settings keep the portrait default. Manual rotation, reload and safe-area controls remain available.

### Heads-up

- Existing projects keep their SDK pin. Explicitly upgrade the SDK to use automatic orientation; older CLI versions still open this shell in portrait.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.48.2 |
| Godot client | 0.22.0 |
| H5 client | 0.20.0 |
| Cocos client | 0.13.0 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.15.0 |
| Rust Room Mock | 0.14.1 |

## 0.21.8 - 2026-11-11

### Fixed

- `builda-online install` and `builda-online upgrade` now survive unstable or high-latency networks: manifest and package downloads retry transient failures (dropped connections, timeouts, DNS/TLS errors, HTTP 408/425/429/5xx) a bounded number of times with backoff, honoring `Retry-After`, and resume an interrupted download from where it stopped when the server supports it. Every package is still verified against its SHA-256 before anything is installed; a 404 or other permanent error still fails immediately.

### Heads-up

- No game code changes are required, and the client protocol and Room ABI are unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.48.2 |
| Godot client | 0.22.0 |
| H5 client | 0.20.0 |
| Cocos client | 0.13.0 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.15.0 |
| Rust Room Mock | 0.14.1 |

## 0.21.7 - 2026-11-11

### Fixed

- `requestToken` no longer waits for server clock calibration; tokens are returned as soon as the host answers, and calibration runs in the background.
- `getServerTime` now works on slow networks: it waits up to `opts.timeoutMs` (10 seconds by default, previously capped at 1 second), compensates for network round-trip time, retries transient errors a bounded number of times, and re-syncs after the device sleeps. Right after a failed sync, calls return `NETWORK` immediately for a moment instead of hitting the network again.
- `getRoleInfo`, `playerData.getMany`/`listKeys`, `config.read` and `iap.getPendingOrderIds` are faster on high-latency networks and default to a 15-second timeout (previously 5 seconds). Reads retry transient failures a bounded number of times within the timeout (honoring `Retry-After`) and retry once with a fresh token if the platform rejects an expired one. Identical concurrent Player Data reads share one request, while each call keeps its own `timeoutMs`. Result shapes and error codes are unchanged.
- Builda Online clients connect with fewer sequential round trips on high-latency networks: `connect()` returns one round trip sooner, a join started while `connect()` is still pending is sent right behind authentication, a RoomReady update ends the wait immediately, and Room WebSocket reconnects open the socket early (except on Unity WebGL).

### Heads-up

- If a pipelined join fails because the authentication outcome is unknown, the client SDKs report `CONTROL_OUTCOME_UNKNOWN`. Retry the same call with the same arguments (the SDK reuses its idempotency key for up to 5 minutes), or pass your own `idempotencyKey`. Never start a second, different join for the same player.
- Network snapshots add an optional `degraded` field: `false` for a Room WebSocket the platform chose as primary, `true` only for a fallback. Existing `transport` values are unchanged.
- No game code changes are required, and the client protocol and Room ABI are unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.48.1 |
| Godot client | 0.22.0 |
| H5 client | 0.20.0 |
| Cocos client | 0.13.0 |
| Unity client | 0.21.0 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.15.0 |
| Rust Room Mock | 0.14.1 |

## 0.21.4 - 2026-11-11

### Added

- Room servers can create a separate Room for a fixed list of current players. The four client SDKs preconnect, follow the platform decision and switch Rooms automatically, with start, completion and failure notifications.
- Destination Rooms can read trusted switch origin metadata. Lobby/portal/match/return recipes and executable Room switch standards ship with the SDK archives.

### Fixed

- A target disconnect before the completion notification is delivered now recovers the same Room lifecycle without repeating the completion event or host entry.
- Delayed notifications for cancelled switches no longer block the source Room from reconnecting. Unknown results remain eligible for authoritative recovery.
- H5 and Cocos retain bounded, payload-free control recovery and Room switch timing evidence in network snapshots. Request timeouts and retry behavior are unchanged.
- Rust Rooms reading dynamic config tables no longer import the forbidden random-seed interface through the SDK cache. The cache uses BTreeMap, and the WASI import safety regression is retained from the production hotfix.

### Heads-up

- The Room switch API requires compatible Builda Online services. Deploy platform support before publishing this SDK. Existing projects retain their version pins and existing Room artifacts remain supported.
- Completion notifications provide the new Room handle. Game callbacks observe the transfer and do not perform a second leave or join.
- Rust Room code must use BTreeMap / BTreeSet instead of std HashMap / HashSet / RandomState, which can import wasi:random/insecure-seed and fail deployment validation.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.48.1 |
| Godot client | 0.21.2 |
| H5 client | 0.19.3 |
| Cocos client | 0.12.3 |
| Unity client | 0.20.2 |
| TypeScript Room SDK | 0.25.0 |
| Rust Room SDK | 0.25.1 |
| TypeScript Room Mock | 0.15.0 |
| Rust Room Mock | 0.14.1 |

## 0.20.3 - 2026-11-09

### Added

- Dynamic config tables: read-only JSON the author publishes with `builda config push`. Clients read them with `Builda.config.read(table)`, Godot with `config_read`, Unity with `ConfigRead`. Rooms read them with `this.config.read(table)` or `context.read_config(table)`.

### Heads-up

- Rooms built with this SDK need the Builda Online platform to provide `builda:game-config@1.0.0`. Existing Rooms are unaffected and need no code changes.
- A config table read on the client or in a Room is shared and read-only. Copy it before changing it.
- Clients see a new table version within about a minute; Rooms within about 2 seconds. A client read never waits for the recheck.
- Godot and Unity: every config read copies the whole table across the engine bridge. Read when a scene starts and keep the result; never read every frame.

### Fixed

- The Builda Online guidance for Game Data, Player Data, Cloud State, dynamic config tables, GameData queues and minute-period events is now in English, as are the Room SDK doc comments and READMEs for these features. No API or behavior changes; Rooms need no code changes.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.47.1 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.24.3 |
| Rust Room SDK | 0.24.2 |
| TypeScript Room Mock | 0.14.3 |
| Rust Room Mock | 0.13.2 |

## 0.19.4 - 2026-11-06

### Changed

- Add Game Data discovery and storage-selection guidance to the Chinese and English SDK guides.
- Clarify the difference between client Player Data observation and authoritative Room operations, and document local Mock persistence accurately.
- Remove the stale, hard-coded update date from both SDK guides. No API or game code changes are required.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.46.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.4 |
| Rust Room SDK | 0.23.4 |
| TypeScript Room Mock | 0.13.1 |
| Rust Room Mock | 0.12.1 |


## 0.19.3 - 2026-11-05

### Changed

- The Godot and Unity localization examples now list all 11 languages the Builda App supports. These are examples, not a required set: a game can ship fewer languages and use the fallback for the rest. No game code changes are required.
- The localization guides now explain font checks for Thai and Vietnamese and how to test each language.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.46.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.4 |
| Rust Room SDK | 0.23.4 |
| TypeScript Room Mock | 0.13.1 |
| Rust Room Mock | 0.12.1 |

## 0.19.2 - 2026-11-05

### Changed

- Maintenance release with no SDK behavior, API or guidance changes from 0.19.1. Upgrading is optional.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.46.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.4 |
| Rust Room SDK | 0.23.4 |
| TypeScript Room Mock | 0.13.1 |
| Rust Room Mock | 0.12.1 |

## 0.19.1 - 2026-11-05

### Changed

- Game Data `rate_limited` errors now carry readable messages for traffic allowance limits. No game code changes are required; keep handling errors by `reason` and treat unknown reasons as a general retry-later case.

### Heads-up

- `fresh` on Game Data reads is now marked deprecated in the TypeScript and Rust Room SDKs. It stays accepted for compatibility, has no guaranteed effect and should not be set. Use `update` when a change depends on the latest value.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.46.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.4 |
| Rust Room SDK | 0.23.4 |
| TypeScript Room Mock | 0.13.1 |
| Rust Room Mock | 0.12.1 |

## 0.19.0 - 2026-11-04

### Added

- Game Data: per-game objects, sorted indexes and counters shared across Rooms, available in the TypeScript and Rust Room SDKs. See the Online Skill's Game Data guide.
- Asynchronous Room tasks: use `runAsync` / `spawn_local` with `*Async` / `*_async` calls.
- The local Room Mocks now keep confirmed Game Data between restarts.
- After changing multiplayer behavior, the Online Skill now tells you how to test the change locally before deploying, with the Mock command for your project. No game code changes are required.
- The Online Skill now joins the Builda App Room chat by default when adding multiplayer, using `team_id` 0 for room-wide chat. Tell your agent if you want team-only chat or no chat. Existing games are unchanged until your agent next works on multiplayer.
- The SDK guides now list the 11 languages the Builda App supports for `Builda.runtime.language()`. No game code changes are required; keep falling back for languages your game does not translate.

### Changed

- The Game Data guide now lists the `rate_limited` reasons for traffic allowance limits: `quota_wait_too_long`, `quota_queue_full`, `quota_deadline_short`, `quota_replica_memory`, `quota_shutdown` and `attempt_budget_exhausted`.
- The Game Data guide now covers traffic allowance across all Rooms, leaderboard write limits, and estimated values from very frequent counter adds.

### Heads-up

- Do not set `fresh` on Game Data reads. The option remains for compatibility, has no guaranteed effect and cannot give a newer value. To show a player their own change, use the written value or write result; for correctness use `update` or `compareExchange`.
- Allowance is calculated per game across all Rooms and counts reads as well as writes. Code that handles `rate_limited` by `reason` should treat unknown reasons as a generic limit.
- Game Data message queues remain paused.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.46.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.3 |
| Rust Room SDK | 0.23.3 |
| TypeScript Room Mock | 0.13.0 |
| Rust Room Mock | 0.12.0 |

## 0.17.6 - 2026-10-30

### Changed

- Preserve local Mock persistence and Game Data error guidance from SDK 0.15.3 while adding local resource diagnostics and the staged multiplayer integration workflow.
- Check online client, source compiler and runtime compatibility before publishing changed multiplayer packages. Existing published Room artifacts remain independent of later source uploads.
- Report incompatible source uploads clearly and preserve the previous deployment receipt when recording a new receipt fails.
- Retire author-initiated Room migration commands. Normal gameplay, source deployment and platform-managed recovery remain available.

### Heads-up

- Rebuild Room source only in an environment supporting Room Contract 0.16.0. Unknown writes must retain their original recovery handles; do not repeat them as new writes.
- Local Mock persistence and resource checks do not prove online permissions, durability or runtime compatibility.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.45.0 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.3 |
| Rust Room SDK | 0.23.3 |
| TypeScript Room Mock | 0.13.0 |
| Rust Room Mock | 0.12.0 |

## 0.17.5 - 2026-10-29

### Changed

- Combine current public Game Data guidance with local resource diagnostics and preserve paused queue behavior.

- Report incompatible Room source uploads with an explicit error code and an approved upgrade, local test and redeploy workflow.
- Preserve existing published server releases when a new source upload fails.
- Retry temporary Windows file locks when recording a deployment receipt, preserving the last complete receipt on failure.

- Share one client API contract across Godot, H5, Cocos and Unity.
- Keep base SDK releases independent of Online deployment when Online contracts and Room build inputs are unchanged.
- Require accepted platform compatibility before publishing changed client contracts or Room build inputs.
- Include current target Player Data and asynchronous Room support and retryable client leave fixes.
- Preserve local resource warnings, first-time installation checks and the staged multiplayer integration workflow.
- Room Contract 0.16.0 requires a compatible online runtime before rebuilding and deploying Room artifacts.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.43.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.22.4 |
| Rust Room SDK | 0.22.6 |
| TypeScript Room Mock | 0.11.1 |
| Rust Room Mock | 0.10.1 |

## 0.17.1 - 2026-10-27

### Changed

- Preserve the installation source when retrying language selection, and prepare project-local TypeScript Mock dependencies before claiming readiness.
- Separate tool installation from gameplay configuration and online game binding.
- Keep the first client draft unpublished while deploying and verifying its matching Room; validate only the selected game engine.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.39.1 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.7.0 |
| Rust Room Mock | 0.6.1 |

## 0.17.0 - 2026-10-27

### Changed

- Add read-only `builda-online updates`: discover published releases at the start of development and recommend upgrades without changing the pinned SDK until authorized. Read-only reviews never repair dependencies.
- Fix Windows prerequisite invocation for project paths containing spaces and launch PowerShell independently of PATH.
- Add `check --local` for first-time local development without online game binding; online checks and deployment still require a real binding.
- Harden the shared Room examples against malformed messages and schedule final closure on a later tick, with recovery-safe state and regression coverage for both languages.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.39.0 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.7.0 |
| Rust Room Mock | 0.6.1 |

## 0.16.2 - 2026-10-27

### Changed

- Correct TypeScript message and player identity examples, reuse the tested shipped Room, and document shared-module upload boundaries with isolated source validation.
- Centralize performance analysis across server compute, latency, client frame rate, capacity/cost and stability. Refine language recommendations by code reuse and maintenance needs; prioritize Rust for explicit server-compute goals, including H5, without automatic migration or unmeasured performance claims.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.38.2 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.7.0 |
| Rust Room Mock | 0.6.1 |

## 0.16.1 - 2026-10-27

### Changed

- For a new Room without an existing language choice, recommend Rust by default and TypeScript for H5 games. Preserve existing Rooms and explicit choices; clarify that JavaScript H5 clients can reuse portable logic with a TypeScript Room, while browser dependencies and authoritative state stay separate.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.38.1 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.7.0 |
| Rust Room Mock | 0.6.1 |

## 0.16.0 - 2026-10-27

### Heads-up

- Multiplayer guidance now follows a staged two-client integration workflow with resumable project evidence. Correct Rust API examples, Cocos coverage, offline locked-install behavior, and the distinction between static checks and online verification.

- Rust Room guidance now requires explicit collection and allocation bounds, peak-memory review, lifecycle cleanup, and repeat-cycle/restore evidence. Local Mock warnings do not certify online WASM memory usage.

- Local Room Mocks now report nonfatal resource warnings to the terminal and a persistent AI-readable health report. Exact byte/count checks and 25% time-window headroom help find costly gameplay without shutting down the local Room. Agents must inspect the report after testing. CPU/fuel and WASM memory remain online-only verification.

- Multiplayer development now requires proactive local Mock acceptance with two distinct clients before completion or upload. Agents report reproducible results and blockers separately from online verification; builds and Mock startup alone are not acceptance.

- Removed the author-facing Room migration and migration-status commands. Room placement and checkpoint scheduling are managed by the platform. Existing Room checkpoint/restore callbacks and automatic client reconnection remain supported. Remove these commands from custom maintenance scripts when upgrading.

### Changed

- Packaging and release coordination improvements.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.38.0 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.7.0 |
| Rust Room Mock | 0.6.1 |

## 0.15.3 - 2026-10-29

### Added

- Local TypeScript and Rust Room Mocks save completed Game Data, player data and mock orders so local tests can continue after restarting. Live Room state and recovery handles are not restored.
- Game Data errors include readable explanations for rate limits and access blocks; report the error code, reason and retry delay alongside the explanation, and use code and reason for program logic.
- Game Data lets Rooms in the same game share objects, sorted indexes and counters. The Online Skill can suggest it when it fits the game, and the Room SDK guides describe how to use it. Message queues remain paused.
- Room code can use asynchronous target Player Data for players in the same game, including players in other Rooms or offline. Conditional updates use a synchronous, pure callback and keep recovery handles for unknown writes.
- Ready asynchronous tasks can progress between gameplay ticks. Review code that assumes continuations run only during ticks; lifecycle hooks remain synchronous.

### Heads-up

- When the online service exhausts retries after confirmed rate-limit rejections, Game Data may now return `rate_limited` and a reason instead of `timeout`. Update code that branches only on `timeout`; use `retryAfterMs` / `retry_after_ms` for bounded retries. For `outcome_unknown`, resume with the original recovery handle if present; otherwise stop automatic retries and report the unknown result. Do not repeat the business write as a new operation.
- Rebuild Room artifacts only in a compatible environment supporting Room Contract 0.16.0. Keep recovery handles for unknown writes and do not repeat a business operation as a new write.
- Local Mocks do not prove online permissions, durability, or runtime compatibility. SDK APIs remain source-compatible.

### Fixed

- Local Mock writes no longer report success after saving fails; Rust Mock saves order completion and rewards together.

- Clarify synchronous and asynchronous Room data calls, permission errors and gameplay message bandwidth; remove obsolete examples from user guidance.
- Keep the machine-readable Room contracts in Mock packages while excluding implementation notes intended for platform maintainers. No game code changes are required for this documentation cleanup.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.44.2 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.23.2 |
| Rust Room SDK | 0.23.2 |
| TypeScript Room Mock | 0.12.1 |
| Rust Room Mock | 0.11.1 |

## 0.14.7 - 2026-10-28

### Added

- Game Data lets Rooms in the same game share objects, sorted indexes and counters. The Online Skill can suggest it when it fits the game, and the Room SDK guides describe how to use it. Message queues remain paused.
- Room code can use asynchronous target Player Data for players in the same game, including players in other Rooms or offline. Conditional updates use a synchronous, pure callback and keep recovery handles for unknown writes.
- Ready asynchronous tasks can progress between gameplay ticks. Review code that assumes continuations run only during ticks; lifecycle hooks remain synchronous.

### Heads-up

- Rebuild Room artifacts only in a compatible environment supporting Room Contract 0.16.0. Keep recovery handles for unknown writes and do not repeat a business operation as a new write.
- Local Mocks do not prove online permissions, durability, or runtime compatibility. SDK APIs remain source-compatible.

### Fixed

- Clarify synchronous and asynchronous Room data calls, permission errors and gameplay message bandwidth; remove obsolete examples from user guidance.
- Keep the machine-readable Room contracts in Mock packages while excluding implementation notes intended for platform maintainers. No game code changes are required for this documentation cleanup.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.43.0 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.22.3 |
| Rust Room SDK | 0.22.5 |
| TypeScript Room Mock | 0.10.3 |
| Rust Room Mock | 0.9.5 |

## 0.14.6 - 2026-10-27

### Added

- Room code can use asynchronous target Player Data for players in the same game, including players in other Rooms or offline. Conditional updates use a synchronous, pure callback and keep recovery handles for unknown writes.
- Ready asynchronous tasks can progress between gameplay ticks. Review code that assumes continuations run only during ticks; lifecycle hooks remain synchronous.

### Heads-up

- Rebuild Room artifacts only in a compatible environment supporting Room Contract 0.16.0. Keep recovery handles for unknown writes and do not repeat a business operation as a new write.
- Local Mocks do not prove online permissions, durability, or runtime compatibility. SDK APIs remain source-compatible.

### Fixed

- Clarify synchronous and asynchronous Room data calls, permission errors and gameplay message bandwidth; remove obsolete examples from user guidance.
- Keep the machine-readable Room contracts in Mock packages while excluding implementation notes intended for platform maintainers. No game code changes are required for this documentation cleanup.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.42.5 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.22.2 |
| Rust Room SDK | 0.22.4 |
| TypeScript Room Mock | 0.10.2 |
| Rust Room Mock | 0.9.4 |

## 0.12.4 - 2026-10-27

### Fixed

- Unity now safely starts an immediate Room leave retry after a failed attempt, preserving the original operation and concurrent-call behavior.

- Godot now recognizes successful Room leave receipts and allows gameplay to continue after a confirmed leave. Invalid or mismatched receipts still keep the leave pending. No game code changes are required.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.36.0 |
| Godot client | 0.20.1 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.1 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.6.18 |
| Rust Room Mock | 0.5.19 |

## 0.12.3 - 2026-10-26

### Fixed

- Spine binary skeletons (`.skel`) and texture atlases (`.atlas`) are now allowed under `res/**` in `assets.zip`, and `.skel` is now allowed in the H5 main bundle (`.atlas` already was).
  Large Spine projects can move skeletons, atlases and their `.png` pages out of the main bundle into `res/**` and load them with `Builda.assets.url()`. This needs Builda CLI 0.4.109 or later; existing games need no code changes.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.36.0 |
| Godot client | 0.20.0 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.0 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.6.18 |
| Rust Room Mock | 0.5.19 |

## 0.12.1 - 2026-10-23

### Fixed

- Failed or timed-out Room leave keeps its handle and reuses the same operation on retry. Concurrent calls share one attempt; gameplay, reconnect and new admissions pause until release is confirmed.
- On services supporting retryable leave, Room data connection loss does not prevent confirmation. Older services keep the live-data-channel fallback and cannot confirm after that channel is lost.

### Heads-up

- A pending leave reports `ROOM_LEAVE_PENDING`; success closes the Room once. Keep the handle and retry leave; an unknown or expired receipt is not a successful leave.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.36.0 |
| Godot client | 0.20.0 |
| H5 client | 0.18.0 |
| Cocos client | 0.11.0 |
| Unity client | 0.19.0 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.6.18 |
| Rust Room Mock | 0.5.19 |

## 0.12.0 - 2026-10-22

### Added

- Query important resource and Room failure alerts with `builda-online alerts --since 30m --json`, optionally filtered by `--room-id`. Alerts are saved separately from user logs, include measured limits and actions, and aggregate repeated observations with first/last times and counts. Delivery is best effort; empty results do not prove health. Existing log commands remain compatible.

- Query your current game's recent multiplayer logs with `builda-online logs --since 30m`; you no longer need to know a Room ID. Results identify each Room and Artifact and include bounded drop statistics and exit summaries. `builda-online logs <room-id>` remains supported with its existing response.
- Game-wide results explicitly report `partial` or `has_more` when a query reaches its limits. Narrow the time range or use a returned Room ID for detail; no output does not prove that the game is healthy.

### Fixed

- Increased the online Room fuel warning threshold to 200,000,000 and the hard limit to 2,000,000,000 per lifecycle callback. Elapsed-time protection still applies independently; fuel is not a CPU-time unit. Existing games need no code changes.
- Raised online per-user bandwidth limits to a 5-second average of 20 KB/s upstream and 80 KB/s downstream, with 1-second bursts up to 40 KB and 160 KB. The 5-second warning averages are 10 KB/s and 40 KB/s; Room quotas scale with active users. Excess gameplay frames are dropped while connections remain available.
- Updated the public resource limits contract to 1.1.0 and the resource guidance included with the multiplayer Skill and local Mock packages. Local source Mocks do not enforce WASM fuel.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.35.0 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.11 |
| TypeScript Room Mock | 0.6.18 |
| Rust Room Mock | 0.5.19 |

## 0.11.2 - 2026-10-22

### Fixed

- Private room creation can wait up to 60 seconds without prematurely closing the connection. Other request deadlines are unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.34.0 |
| Godot client | 0.19.2 |
| H5 client | 0.17.2 |
| Cocos client | 0.10.2 |
| Unity client | 0.18.3 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.10 |
| TypeScript Room Mock | 0.6.17 |
| Rust Room Mock | 0.5.18 |

## 0.9.7 - 2026-10-19

### Fixed

- The SDK integration guidance (the entry `SKILL.md` and all engine and capability topics) is now in English, so the many AIs used by game makers worldwide can understand the integration rules precisely;
  the AI still talks to you in your own language. The integration rules themselves are unchanged; existing games need no code changes.
- Corrected the file-count limit for `assets.zip` in the integration guidance and the developer guide: the actual limit is 10000 files (the docs previously still said 500).
- The full description of the leaderboard publish config (`rankBoards` field constraints, full-update semantics, which changes clear historical scores) has been merged into the SDK's `md_rankboards.md`,
  so the AI can fully configure leaderboards from the SDK guidance alone; the configuration rules themselves are unchanged.
- UI text in the `builda dev` test shell and the Web mock (buttons, payment/ad/input mock panels, console hints) now follows the browser language:
  Chinese when the browser's preferred language is Chinese, English otherwise. `builda_mock_lang` still only affects the `runtime.language()` the game reads.
- This changelog and the comments in the SDK interface files (`builda-sdk.d.ts`, the Godot `builda.gd` / `BuildaClient.gd` / `BuildaMic`,
  and the Unity C# and `.jslib` wrappers) are now in English. Only comments changed; no API or behavior changes.
  `sdk install` does not overwrite an existing `scripts/BuildaClient.gd`, so a project's own copy keeps its current comments.
- The Builda Online multiplayer Skill (`builda-online` 0.34.0) and the log diagnostics Skill (`builda-online-diagnostics` 0.4.2) are now in English,
  including the installation guide and all references. The multiplayer workflow and rules are unchanged; the AI still talks to you in your own language.
- The Builda Online client SDKs (Godot, H5, Cocos, Unity), the TypeScript and Rust Room SDKs and their local Mocks, and the
  example projects now have English code comments, READMEs and changelogs. Only comments and documentation changed; no API or
  behavior changes, and existing games need no code changes. Each package gets a patch release (see the table below).

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.34.0 |
| Godot client | 0.19.1 |
| H5 client | 0.17.1 |
| Cocos client | 0.10.1 |
| Unity client | 0.18.2 |
| TypeScript Room SDK | 0.14.11 |
| Rust Room SDK | 0.14.10 |
| TypeScript Room Mock | 0.6.17 |
| Rust Room Mock | 0.5.18 |

## 0.9.6 - 2026-10-10

### Added

- `playerData.getMany` / `listKeys`: published games can read the current player's own Player Data without joining a multiplayer room; supported in H5, Godot, and Unity.

### Heads-up

- Player Data results may lag, and revision/source are not guaranteed to be up to date; use them for display only, never to decide rewards, deductions, payments, or crop stealing, and never write a whole save back to overwrite.
  Business actions belong to the Online game server; a later stale read must not override the result of an authoritative action or trigger a replay. privateKV remains a separate private byte save.
- int64 and revision are strings, bytes is a Base64 type tree; schemaVersion is a uint32 number or null. Draft playtesting does not provide this read.
- Player Data queries use the raw field names defined by the game server and do not apply the identifier rules of privateKV/payId/rankId; example fields and the mock do not mean the data already exists in production.
- Existing games need no code changes.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.33.0 |
| Godot client | 0.19.0 |
| H5 client | 0.17.0 |
| Cocos client | 0.10.0 |
| Unity client | 0.18.1 |
| TypeScript Room SDK | 0.14.10 |
| Rust Room SDK | 0.14.9 |
| TypeScript Room Mock | 0.6.16 |
| Rust Room Mock | 0.5.17 |

## 0.8.21 - 2026-09-29

### Added

- English versions of the SDK developer guide and the Builda Online user docs: `game-sdk/sdk-guide.en.html`, `online/index.en.html`;
  a link in the top-right corner switches between Chinese and English, and the content matches the Chinese version.
- The "iap: in-app purchase payment" and "ad: rewarded video" sections of the SDK developer guide can be linked directly: `sdk-guide.html#iap`, `sdk-guide.html#ad`.
- The Builda Online multiplayer notes in the SDK developer guide moved from the top of the page to the last section of "Capability details and usage rules" (`sdk-guide.html#online`).
- The Builda Online user docs now cover rank score (`rankScore`), Room player data, payment fulfillment (`grantBy`,
  `doOrder` / `fulfill`), and how the local Mock can simulate player data and fake-order fulfillment.
- The gameplay design advice in the multiplayer development Skill no longer implies that action/shooter games must be server-authoritative: client reporting plus Room validation also works; when ranking or
  rewards are introduced, the AI re-evaluates the anti-cheat approach together with you instead of requiring a rework by default.
- The SDK integration guidance is split into a short entry plus topics per engine (HTML5 / Unity / Godot) and per capability (save, payments and ads, leaderboards, audio assets,
  microphone, motion sensing, etc.): the AI reads only your engine and the capabilities used this time, so it reads less and faster; the integration rules themselves are unchanged.
- The multiplayer development Skill is likewise split by stage and engine: solution discussion, writing the client, writing the Room, local integration testing, and going live each read their own docs;
  client examples cover only your engine (Godot / H5 and Cocos / Unity), and Room examples cover only your chosen TypeScript or Rust. The AI reads noticeably
  less; multiplayer rules, solution confirmation, and release order are unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.33.0 |
| Godot client | 0.19.0 |
| H5 client | 0.17.0 |
| Cocos client | 0.10.0 |
| Unity client | 0.18.1 |
| TypeScript Room SDK | 0.14.10 |
| Rust Room SDK | 0.14.9 |
| TypeScript Room Mock | 0.6.16 |
| Rust Room Mock | 0.5.17 |

## 0.8.19 - 2026-09-24

### Added

- The SDK package now ships this changelog: after upgrading it is at `.builda-agent/sdk-guidance/<version>/CHANGELOG.md`, and the changelog for the latest public version
  is at `<SDK download URL>/game-sdk/CHANGELOG.md`.
- The integration Skill requires the Agent to proactively tell the user what changed after upgrading the SDK; when there are items that require code changes, it must get the user's consent before changing code.
  When the user asks about a new version, the Agent reads the latest changelog to answer and does not upgrade on its own.
- The SDK developer guide (`game-sdk/sdk-guide.html`) and the Builda Online user docs now use the same colors, fonts, and component styles as the Builda main site; content unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.32.0 |
| Godot client | 0.19.0 |
| H5 client | 0.17.0 |
| Cocos client | 0.10.0 |
| Unity client | 0.18.1 |
| TypeScript Room SDK | 0.14.10 |
| Rust Room SDK | 0.14.9 |
| TypeScript Room Mock | 0.6.16 |
| Rust Room Mock | 0.5.17 |

## 0.8.18 - 2026-09-24

### Added

- Multiplayer ranked matchmaking can submit rank scores: a solo player joining the queue passes `rankScore`, and a Party leader passes `memberRankScores` for all members
  (Godot: `rank_score` / `member_rank_scores`; Unity: `MatchJoinOptions.RankScore` / `MemberRankScores`).
  Scores are provided by the game; the platform only validates shape and range (0 to 2^53−1), not authenticity.

### Fixed

- When a matchmaking Room is connected but still waiting for all players to activate, the SDK extends the room-entry wait once and renews the Ticket, so long waits no longer falsely report a connection timeout.
- The Unity multiplayer SDK's runtime tests now compile with the NUnit bundled in Unity 2021.3; runtime behavior is unchanged.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.32.0 |
| Godot client | 0.19.0 |
| H5 client | 0.17.0 |
| Cocos client | 0.10.0 |
| Unity client | 0.18.1 |
| TypeScript Room SDK | 0.14.10 |
| Rust Room SDK | 0.14.9 |
| TypeScript Room Mock | 0.6.16 |
| Rust Room Mock | 0.5.17 |

## 0.8.16 - 2026-09-24

### Added

- `Builda.runtime.appVersionAtLeast("1.84.0")` checks whether the host App is new enough to support a capability; it returns a boolean synchronously,
  comparing semantic versions segment by segment (Godot `builda.runtime_app_version_at_least`, Unity `BuildaSDK.RuntimeAppVersionAtLeast`).
  Do not fetch the version string and compare it yourself: `"1.9.0"` and `"1.10.0"` would compare the wrong way.
- `Builda.runtime.appVersion()` returns the host App's raw version, for display or reporting only. Hosts older than App 1.84.0 and the local
  mock always return `"1.83.0"`; locally, use the URL parameter `builda_mock_app_version=1.84.0` to take the other branch.
- `Builda.runtime.setKeepScreenOn(enabled)` toggles keeping the screen on; requires host App 1.84.0 or later. The returned `enabled` is the state actually
  in effect; older hosts return `UNSUPPORTED_CMD`, which you can simply treat as "not supported". It is scoped to the current game session; no need to reset it on exit.
- The integration guidance now covers motion sensing / gyroscope: the game listens to `deviceorientation` directly; it is not an SDK API; iOS requires App 1.84.0.

### Fixed

- Local mock: `setMuted(true, "bgm")` no longer mutes sound effects too, matching real devices; omitting group is equivalent to `"bgm"`.
- Local mock: when `playBGM` / `playSFX` hit the browser's autoplay block, they return `{ok: true, data: {available: false}}`
  instead of throwing an unhandled rejection.
- Local mock: `timeoutMs` of `requestMicrophone` now actually takes effect, so it no longer hangs when the permission prompt is never answered.
- Local mock: when `setKeepScreenOn` does not take effect, the reason is printed to the console; keep-screen-on cannot be verified while the page is not visible (headless, minimized, background tab).
- The integration guidance now states the mute layering rule: sound the player turned off in the App cannot be brought back by the game's `setMuted(false)`; after temporarily ducking audio, the game must remember to undo it.

### Multiplayer SDK versions

Same as 0.8.15.

## 0.8.15 - 2026-09-23

Compared with the previous public version 0.7.1, includes all changes from internal versions 0.8.0 - 0.8.14.

### Heads-up

- In-app purchases move to the new `Builda.iap` namespace; `Builda.pay` is frozen as legacy: existing games keep working, but new code must not integrate it.
  The difference is that `iap.showPayPanel` **does not claim automatically**: `success` only means the payment succeeded, and the order stays in the paid state.
  For orders whose granter is `client`, after the game idempotently grants the items by `orderId` it must call `Builda.iap.claim(orderId)`.
  When migrating from `pay` to `iap`, add this step.
- Each `payPoints` pay point in `builda.publish.json` carries the granter `grantBy`: `"client"` (omitted or empty string means the same) or `"room"`.
  `"room"` must be declared explicitly, and the `orderId` handed to Room `doOrder`; the client neither grants nor claims.

### Added

- `Builda.iap.showPayPanel(saleId, { grantBy })`: responds with `{success, orderId, grantBy}`; `grantBy` is the granter frozen for this order,
  and the game relies on it to decide between granting locally and handing off to the Room (Godot `iap_show_pay_panel`, Unity `IapShowPayPanel`).
- `Builda.iap.claim(orderId)` returns `{orderId, status}`; a client claim on a `room` order does not change its status.
- `Builda.iap.getPendingOrderIds()` queries the current player's orders that are paid but not yet delivered; recovering pending orders uses the same idempotent granting logic as a successful payment.
- Multiplayer Room adds player data (`cloudEnqueue` / `cloudFlush`): a successful `cloudEnqueue` means the write is queued; when you need to confirm it took effect,
  call `cloudFlush` and wait for applied.
- Multiplayer Room adds payment fulfillment: the `doOrder` callback decides, then calls `fulfill` to grant; `cloudEnqueue` / `cloudFlush` cannot be called inside the payment callback.
- The TypeScript / Rust Room Mock can simulate player data and fake payment fulfillment locally, so the full loop runs without going live.

### Fixed

- Writing a negative int64, negative float64, or negative increment in a TypeScript Room no longer causes the Room to be closed.

### Multiplayer SDK versions

| Component | Version |
| --- | --- |
| builda-online Skill | 0.31.5 |
| Godot client | 0.18.1 |
| H5 client | 0.16.1 |
| Cocos client | 0.9.1 |
| Unity client | 0.17.1 |
| TypeScript Room SDK | 0.14.10 |
| Rust Room SDK | 0.14.9 |
| TypeScript Room Mock | 0.6.16 |
| Rust Room Mock | 0.5.17 |

## 0.7.1 and earlier

No changelog was compiled. For the history of each multiplayer component, see the `CHANGELOG.md` of each package under `online/users/sdk/`.
