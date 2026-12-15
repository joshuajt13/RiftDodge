# Architecture — RiftDodge

## Overview
RiftDodge is a client-only single-page web app forked from DodgeTrainer. It keeps the forked **pure-TypeScript simulation engine** (`src/engine/`) and deterministic fixed-timestep design, then evolves it for grounded walking movement and a four-ability champion kit (Q/W/E/R), enemy dummies with execute thresholds, and an X-shaped execute/telegraph system. An **input layer** (`src/input/`) translates pointer/keyboard/Pointer-Lock events into `InputCommand`s (right-click move, hold/drag, `S` Stop, ability press/hold/release, hotkeys); the **Canvas 2D renderer** (`src/render/`) draws the grounded lane/rift terrain, walking champion with foot shadows and gait animation, ability telegraphs/echoes/hooks, and VFX with 100% original procedural visuals; **settings** (`src/settings/`) persist League-style mouse options and ability keybinds to `localStorage`; **React UI** (`src/components/`) provides HUD, Settings drawer, mode selector, and post-run summary; **drills/modes** are data-driven configs/plugins spawning enemy dummies and hostile skillshots via a registry.

All work in this document describes the **M1+ target after owner approval (D-001)**. In M0 the forked DodgeTrainer `src/` is inherited baseline only and is not modified.

## Inherited baseline -> RiftDodge evolution
| Inherited path | Current baseline role | RiftDodge evolution (M1+, post-approval) |
| --- | --- | --- |
| `src/engine/index.ts`, `math.ts`, `simulation.ts`, `spawner.ts` | Deterministic fixed-step player movement, team/role persistence, seedable projectile spawns, collision helpers | Add grounded champion state (pos, facing, gait phase, velocity), ability state machines (Q charge/release/hook, W buff timer, E dash + delayed echo entity, R X telegraph/execute/recast window), enemy dummy entities with HP and execute threshold, hostile skillshot spawners, `S` Stop + queued order clearing retained |
| `src/engine` geometry helpers | Circle/segment/AOE collision math | Add segment-vs-circle hook sweep, line-sweep echo stun collision, two-crossed-rectangle X-telegraph intersection, execute-threshold checks, deterministic ability timers |
| `src/input/controller.ts` | Right-click move/hold, `S` Stop, pointer-lock + fallback, hotkey dispatch | Add ability inputs: Q press (charge start) / hold / release (fire; short tap threshold -> skewer), W/E/R press, R recast within reset window, keybinds `Q/W/E/R` rebindable; preserve cursor scale/sensitivity/camera speed and ground click indicator wiring |
| `src/settings/storage.ts` | Versioned mouse settings + hotkeys in `localStorage` with validation | Add RiftDodge settings: base movespeed tuning (~355 MS default), ability cooldown reset toggle (sandbox), hitbox overlay, optional ability timer tuning; keep safe defaults + corrupt-data fallback |
| `src/render/canvasRenderer.ts`, `characters.ts`, `vfx.ts`, `render/index.ts` | Arena, original characters, projectiles, VFX, hitbox overlay | Add grounded lane/rift terrain renderer (stone/grass/river-edge), grounded walking character renderer (gait cycle, foot shadows, Y-sorted ground plane), low-key ground click indicator, Q charge/range indicator + hook chain visual, W mist/ripple aura + camouflage ring, E spectral echo path, R X ground telegraph + blink/execute VFX; all 100% original |
| `src/components/*` (`App.tsx`, `Hud.tsx`, `MainMenu.tsx`, `SettingsDrawer.tsx`, `GameOverModal.tsx`, `Icons.tsx`, `CharacterPreviewCanvas.tsx`) | React shell, HUD, settings, mode picker, summary, icons | Add RiftDodge branding and original Vaelor preview, ability bar with cooldown/charge/execute/reset states, mode selector for Hook & Combo Arena / Hook Precision Drill / E-Flash & R-Execute Chain Drill / Free Practice Sandbox, Settings additions for movespeed tuning + cooldown reset + hitbox overlay |
| `src/types/game.ts` | Shared game/mode/settings types | Extend with champion kit types, dummy entities, telegraph/echo entities, mode config, telemetry events |
| `tests/*` | Inherited DodgeTrainer baseline tests (36 passing in source repo) | Evolve/add RiftDodge Vitest suites for Q/W/E/R, Tier-1-boots speed, `S` Stop, execute threshold/reset window, and headless playtest |

## System diagram
```mermaid
flowchart LR
    subgraph Browser["Browser (client-only, no backend)"]
        DOM["React UI - src/components/"] -->|settings edits| SET["Settings store - src/settings/ (schema + localStorage)"]
        EVT["Pointer / Keyboard / PointerLock events"] --> INP["Input layer - src/input/"]
        SET -->|MouseSettings, keybinds, cursor| INP
        SET -->|cursor scale, camera speed, movespeed tuning| RND
        INP -->|InputCommand[] (Move, Stop, QCharge/QRelease, W/E/R, Hotkey, Center, LockToggle)| SIM["Simulation engine - src/engine/ (pure TS, fixed timestep)"]
        DRL["Modes + dummy/skillshot registry - src/drills/ (M1+)"] -->|ModeConfig, spawn spec| SIM
        SIM -->|GameState snapshot| RND["Canvas 2D renderer - src/render/ (grounded terrain, walking champion, ability VFX)"]
        SIM -->|GameState / events| UI["React HUD, ability bar, summary"]
        SIM -->|Telemetry / replay frames| TEL["Telemetry / replay hook - src/engine/telemetry (M2+)"]
    end
    SET -.->|persisted JSON| LS[("localStorage")]
```

## Components
| Component | Responsibility | Owner task | Status |
| --- | --- | --- | --- |
| `src/engine/` | Pure-TS deterministic fixed-timestep simulation: grounded movement (~355 MS Tier-1-boots baseline), right-click move orders, `S` Stop, Q charge/tap/fire/hook-pull state machine, W decaying MS buff timer, E dash + delayed echo stun sweep, R X-geometry telegraph/execute/blink/reset window, dummy entities with execute-threshold HP, hostile skillshot spawner, seeded RNG | T-003 | Blocked (D-001) |
| `src/input/` | Translate raw browser events into timestampled `InputCommand`s; right-click hold/drag; `S` Stop; Q press/hold/release; W/E/R dispatch; Pointer Lock virtual cursor for mouse speed; unlocked edge-pan/center fallback; rebindable hotkeys | T-004 | Blocked (D-001) |
| `src/render/` | Canvas 2D renderer decoupled from engine; grounded lane/rift terrain (stone/grass/river edge), walking champion gait + foot shadows, low-key ground click indicator, Q range/hook, W aura/ring, E echo, R X telegraph/execute VFX, optional hitbox overlay | T-005 | Blocked (D-001) |
| `src/settings/` | Settings schema + defaults + validation; `localStorage` persistence; live-apply of MouseSettings, keybinds, movespeed tuning, cooldown-reset toggle, hitbox overlay | T-004 | Blocked (D-001) |
| `src/components/` | React shell: HUD (timer, hit/dodge counts, ability cooldowns/charge/execute/reset states), mode selector, Settings drawer, Post-run summary, original Vaelor preview | T-005 | Blocked (D-001) |
| `src/drills/` (M1 new) | Mode/drill plugin interface + configs: Hook & Combo Arena, Hook Precision Drill, E-Flash/Dash-Stun & R-Execute Chain Drill, Free Practice Sandbox; dummy/skillshot registries | T-003 / T-005 | Blocked (D-001) |
| `src/app/` (or existing `App.tsx` wiring) | Game loop (rAF accumulator -> fixed engine ticks), wiring input -> engine -> render/UI | T-002 / T-005 | Blocked (D-001) |

## Ability architecture (D-004)

### Q — Tide Harpoon (Tap / Charge Hook)
- **State machine:** `idle` -> `charging` (on Q press and hold past tap threshold) -> `fired` (on release) -> `returning`/resolved -> `idle`. A quick tap (release before tap threshold) skips charge and fires a short-range forward skewer.
- **Charging:** while `charging`, movement speed is scaled down (e.g. 0.65x, tunable) and a crisp original range indicator is rendered along facing/cursor direction; charge time scales hook range linearly between min and max, clamped.
- **Projectile:** hook travels as a fast line/point projectile with a piercing flag but only pulls the **first** enemy champion/dummy hit (subsequent targets are ignored for pull). On first hit, the target is pulled toward the caster along the line and damage/HP hook logic applies; pull strength scales with charge.
- **Geometry:** segment-vs-circle sweep per fixed tick (fast projectiles use swept segments to avoid tunneling); deterministic and pure in `src/engine/`.
- **Tap skewer:** short fixed range, narrow thrust hitbox, reduced/no pull, quick recovery, distinct original VFX.

### W — Abyssal Surge (Movespeed + Phantom Dive)
- **State:** `wBuffMs` remaining timer on champion state, with an initial `+40%` MS multiplier that decays linearly (or eased) to `0%` over the buff duration.
- **Interaction:** stacks additively/multiplicatively with base ~355 MS per a documented formula (baseMS * (1 + wBonus)) and suppresses/reduces conflicting slows appropriately; Q-charge slow applies while charging.
- **Presentation contract:** renderer reads `wActive`/`wIntensity` from engine state to draw a submerged mist/ripple aura and an original camouflage ring indicator around the grounded champion; engine owns only numeric state/timers.

### E — Phantom Undertow (Dash + Delayed Stun Echo)
- **Dash:** on E press, champion dashes directionally (cursor direction or movement facing) over a short fixed distance/time, collision-clamped to arena; dash state blocks conflicting movement input during the dash window.
- **Echo entity:** dash spawns a spectral echo at the dash origin with a fixed delay (~0.85s, tunable) and a return target = caster's current position at echo trigger time. When triggered, the echo rushes back along the line from origin to the caster's current position.
- **Stun geometry:** the returning echo performs a **line-sweep** (swept segment thick enough to represent the echo width) collision against enemy dummies/champions; enemies hit are stunned (`stunMs`) and take damage. One stun application per enemy per echo cast (hit set) to avoid multi-ticks.
- **Determinism:** echo delay, origin, trigger position, and hit set are all explicit engine state fields so tests can assert geometry and timing without rendering.

### R — Deep X Execute (Ground X-Shaped Blink Execute)
- **Telegraph:** on R press, an X-shaped ground telegraph is placed centered at the cursor world position with fixed arm length/width, rotation aligned to the arena axes (or cursor-forward axes — documented once in T-003) and a delay timer of ~0.4s (tunable).
- **Geometry:** X hitbox = union of two crossed rectangles (two rotated capsules/rectangles intersecting at the center). Point-in-X checks test both rectangles; deterministic pure function with explicit edge tests.
- **Detonation:** at telegraph expiry, every enemy inside the X whose current HP is **at or below the execute threshold** (flat or percentage threshold, tunable per dummy/mode) is executed; enemies above threshold take reduced/normal damage or are unaffected per mode config.
- **Blink:** on detonation, the caster blinks to the X center (grounded placement, collision-safe clamped) regardless of whether an execute landed, unless a mode disables blink.
- **Recast reset window:** a successful execute opens a `resetWindowMs` window during which R can be recast/refunded (cooldown reset/recast availability surfaced in state and HUD); window expiry returns R to normal cooldown.

## Interfaces and data flow
All cross-boundary contracts are pure TypeScript types. Engine types import nothing from DOM/browser APIs.

```ts
// src/engine/types.ts (target M1 shape; evolved from forked src/types/game.ts)
export type Vec2 = { x: number; y: number };
export type EntityId = string;

export type AbilitySlot = 'Q' | 'W' | 'E' | 'R';

export interface ChampionState {
  id: EntityId;
  pos: Vec2;                 // world position on ground plane
  radius: number;            // original hitbox radius
  velocity: Vec2;            // zeroed on Stop
  moveOrders: Vec2[];        // queued destinations; cleared on Stop
  facing: Vec2;
  baseMovespeed: number;     // default ~355 (Tier 1 boots feel)
  wBuffMs: number;           // remaining W buff duration
  wBuffTotalMs: number;
  q: { state: 'idle' | 'charging' | 'fired'; chargeMs: number; chargeMaxMs: number; aimDir: Vec2 };
  e: { state: 'idle' | 'dashing' | 'awaitingEcho'; dashDir: Vec2; echoAt?: Vec2; echoDelayMs: number };
  r: { state: 'idle' | 'telegraphing'; center: Vec2; telegraphMs: number; resetWindowMs: number };
  cooldowns: { [K in AbilitySlot]: number };
  stunMs: number;
  alive: boolean;
}

export interface DummyEnemy {
  id: EntityId;
  pos: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  executeThreshold: number;  // HP at/below which R executes
  stunMs: number;
  moveTarget?: Vec2;
  alive: boolean;
}

export type InputCommand =
  | { type: 'MoveTo'; atMs: number; worldPos: Vec2 }
  | { type: 'MoveHold'; atMs: number; worldPos: Vec2 }
  | { type: 'Stop'; atMs: number }
  | { type: 'AbilityPress'; atMs: number; slot: AbilitySlot }
  | { type: 'AbilityHold'; atMs: number; slot: AbilitySlot; aimDir?: Vec2 }
  | { type: 'AbilityRelease'; atMs: number; slot: AbilitySlot; aimDir?: Vec2 }
  | { type: 'Hotkey'; atMs: number; slot: string; pressed: boolean }
  | { type: 'CenterCamera'; atMs: number }
  | { type: 'ToggleCursorLock'; atMs: number };

export interface GameState {
  tick: number;
  timeMs: number;
  seed: number;
  phase: 'idle' | 'running' | 'ended';
  champion: ChampionState;
  dummies: DummyEnemy[];
  hooks: HookProjectile[];
  echoes: EchoEntity[];
  telegraphedX: XTelegraph[];
  hostileProjectiles: Projectile[];
  modeId: string;
  stats: { hits: number; dodges: number; executes: number; stuns: number; elapsedMs: number };
  rngState: number;
}
```

Data flow:
- **Input -> Engine**: `src/input` emits timestamped `InputCommand`s; `src/app` drains them into fixed engine ticks. `Stop` applies before physics integration on the same tick: `velocity = {0,0}` and `moveOrders = []`. Ability commands drive the Q/W/E/R state machines purely through commands + timers.
- **Engine -> Render/UI**: engine returns immutable `GameState`; renderer reads champion/ability/dummy state each `requestAnimationFrame` and draws terrain, walking gait, foot shadows, telegraphs, and VFX; React UI subscribes to derived HUD/ability-bar state and event summaries.
- **Settings -> Input/Render**: `MouseSettings` + keybinds + movespeed tuning persisted as JSON in `localStorage`; live changes update virtual-cursor sensitivity, cursor scale, camera mode/speed, keybind dispatch, and practice tuning.
- **Modes -> Engine**: mode configs spawn dummies with execute-threshold HP bars and hostile skillshots via seeded RNG; registries keep modes data-driven and extensible.
- **Telemetry/replay hook**: `snapshot(state)` per tick feeds optional recorder for replays/slow-mo and reaction telemetry (M2/M3).

External dependencies: none beyond inherited npm packages (React, Vite, Vitest, TypeScript; inherited lucide-react icon package and jsdom in devDependencies). No backend, no external services, no credentials.

## Grounded renderer design
- **Coordinate model:** top-down 2.5D projection where entities have world `pos` on the ground plane; renderer applies a grounded visual offset (shadow at `pos`, sprite/body grounded on the shadow with Y-sort by `pos.y`). Engine remains 2D top-down for deterministic collision; rendering adds the grounded presentation.
- **Terrain:** procedural stone lane tiles, grass verge, and a river-edge band with subtle texture/noise seeded deterministically; clear arena bounds readable through ground contrast.
- **Champion:** original Vaelor silhouette with walking gait cycle driven by movement speed and `gaitPhase` (bob, stride, lean), cast foot shadows, facing-based directional frames, dash/hook/execute pose VFX. No copied sprites or animations.
- **Low-key click indicator:** subtle ground ring/flare at move destination and hold/drag updates, 100% original, never copied from any game UI.
- **Telegraphs:** Q range indicator, E echo path indicator, R X-shaped ground telegraph with crisp stroke and fill timing ring, W aura/ring, all drawn from engine numeric state to keep engine/render decoupled.

## Technology choices
| Area | Choice | Rationale | Decision |
| --- | --- | --- | --- |
| Language/runtime | TypeScript + Vite + React | Forked DodgeTrainer baseline; typed contracts, lightweight UI for HUD/modals/summary | D-003 (Proposed) |
| Simulation | Pure-TS fixed-timestep engine | Deterministic, headless-testable in Vitest, decoupled from rendering | D-003 (Proposed) |
| Rendering | HTML5 2D Canvas with procedural/vector original visuals | 60fps+, zero external art/IP, grounded 2.5D presentation over 2D collisions | D-002 / D-003 |
| Input/mouse feel | Pointer Lock virtual cursor + unlocked fallback; right-click move; `S` Stop; Q/W/E/R inputs | League-style mouse settings & feel + grounded champion kit | D-004 (Proposed) |
| Persistence | Browser `localStorage` (settings/high scores only) | No backend/accounts | D-003 (Proposed) |
| Testing | Vitest (headless engine/settings/kit geometry tests) | Deterministic engine and data contracts are unit-testable without a browser | D-003 (Proposed) |
| Hosting | Local Vite dev/preview in M1; hosting TBD for later releases | No server needed in M1 | Open question |

## Browser Pointer Lock & mouse-speed technical design (retained from DodgeTrainer)
- **Right-click move:** `contextmenu` prevented on the canvas; `mousedown`/`mousemove` (while right button held) and `mouseup` produce `MoveTo`/`MoveHold` world-space targets via screen->world transform. An original low-key ground click indicator renders at the destination; hold/drag updates the indicator and re-issues move orders.
- **Unlocked mode fallback:** normal OS cursor; cursor rendered via original canvas/SVG cursor scaled by `cursorScale`. `mouseSensitivity` applies as a movement multiplier only where a virtual cursor is active; unlocked mode shows a transparent browser-limitation notice explaining OS cursor speed is OS-controlled. Unlocked camera supports `cameraMode: 'unlocked'` with edge-pan/camera-move at `cameraMoveSpeed`, `Space` centers on player, `Y` toggles lock/centered arena.
- **Pointer Lock virtual cursor mode:** on user gesture, request `canvas.requestPointerLock()`. While locked, raw `movementX/movementY` deltas advance an in-game virtual cursor by `mouseSensitivity * cursorScale` factor; OS cursor hidden and original canvas-rendered cursor drawn at virtual position. Deltas clamped/sanitized against spikes. `pointerlockchange`/`pointerlockerror` handlers transparently fall back to unlocked mode. `Esc` exits per browser policy; settings persist.
- **Cursor Scale (0–100):** maps to original cursor draw size and hit-area visual scale (original design only).
- **Hotkeys:** stored in `MouseSettings.hotkeys`; defaults `stop: 'S'`, `q: 'Q'`, `w: 'W'`, `e: 'E'`, `r: 'R'`, plus extensible slots; `keydown` dispatches `Stop`/`AbilityPress`/`AbilityRelease`/`Hotkey` commands; rebinding captured in Settings drawer with conflict checks.

## Non-functional requirements
- **Performance:** >= 60fps on a typical desktop browser during baseline drills; engine fixed timestep (e.g. 60 Hz logical tick with rAF accumulator) decoupled from render; pooling/caps for projectiles, echoes, and VFX.
- **Determinism:** identical seed + same timestamped input script -> identical state hash; engine has no randomness outside seeded RNG and no dependence on wall clock.
- **Reliability/recovery:** settings validated against schema with safe defaults on corrupt `localStorage`; no data loss beyond settings persistence.
- **Accessibility/UX:** keyboard-reachable Settings drawer and controls; scalable cursor; clear browser-limitation notices; responsive canvas sizing; readable ability/execute indicators.
- **Privacy/security:** client-only, no telemetry exfiltration, no external sends, no credentials; any future secret uses environment variables only, never committed.
- **IP compliance:** zero copied animations/sprites/audio/names; 100% original procedural/vector assets enforced in review (D-002).

## Environments
| Environment | Purpose | Access owner |
| --- | --- | --- |
| Local | Development and testing via Vite | Project owner |
| Staging | Independent verification (local preview build) | Reviewer / owner |
| Production | Release (hosting TBD) | Project owner |

## Constraints
- Must not copy League of Legends, Pyke, Riot Games, or `loldodgegame` animations, sprites, audio, champion/ability names, icons, or any third-party IP — all visuals/effects/UI/audio 100% original (D-002).
- Must implement grounded walking on lane/rift terrain with Tier 1 boots ~355 MS base movespeed feel and the Q/W/E/R contract (D-004).
- Must retain League-style controls: right-click click-to-move with low-key ground click indicator, `S` = Stop (immediate halt + clear queued orders), cursor scale, mouse sensitivity, camera move speed, customizable hotkeys (D-004).
- Simulation must remain deterministic and decoupled from rendering (D-003).
- No backend, accounts, external sends, or credential exposure.
- No new application code before owner plan approval (D-001); forked baseline stays untouched in M0.
- Cost limits: no paid overages without explicit owner approval.

## Risks and open questions
| # | Item | Impact | Next step |
| --- | --- | --- | --- |
| 1 | IP similarity creep in Pyke-inspired visuals/names/audio | H | D-002 review checklist; original Vaelor naming and procedural art/SFX; zero-IP audit |
| 2 | Pointer Lock availability/user-gesture/Esc nuances across browsers | M | Unlocked fallback + limitation notice; verify in target browsers |
| 3 | Frame-rate-coupled physics or ability timers causing divergence | M | Fixed-timestep accumulator + seeded RNG; deterministic kit timer tests |
| 4 | Ability geometry edge cases (hook sweep, echo line, X rect union) | M | Pure-TS geometry functions + edge-case Vitest suites |
| 5 | Projectile/VFX-heavy modes drop below 60fps | M | Pooling, caps, canvas batching, perf check |
| 6 | Settings schema churn as modes/champions are added | L | Versioned settings schema + migration/defaults |
| 7 | Awaiting owner approval of scope/kit constants (D-001/D-004) | H | Owner review of plan before any implementation |

Related decisions: `docs/DECISIONS.md` (D-001 approval gate, D-002 zero-IP, D-003 forked stack,
D-004 grounded movement + Q/W/E/R contract)
