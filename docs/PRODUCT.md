# Product — RiftDodge

## Problem
Players of top-down skill-dodging games (MOBA-style, twin-stick, bullet-hell) want to sharpen reactive dodging, movement discipline, and champion combo execution — right-click click-to-move, instant `S` Stop, cursor precision, comfortable mouse sensitivity, and an actual grounded champion kit — outside of live matches where mistakes cost games and teammates. Existing aim/dodge trainers either target FPS flick aim, reduce the player to an abstract floating shape, expose no League-style mouse feel controls, or lean on copied third-party art/animation that cannot be legally reused or extended. RiftDodge forks DodgeTrainer into a grounded lane-combat training arena: a walking champion on stone/grass/river-edge terrain with an original Pyke-inspired kit (Q hook, W movespeed, E dash, R execute), Tier 1 boots movement feel (~355 MS), League-style mouse/stop controls, and a 100% original, procedurally rendered experience built on a clean, data-driven pure-TS core the owner can extend.

## Target users
| User | Need | Current workaround |
| --- | --- | --- |
| Competitive top-down/MOBA players | Practice dodging skillshots and chaining a hook/dash/execute kit with familiar right-click movement and instant `S` Stop | Live matches / custom lobbies (costly, no telemetry) |
| Mechanically focused grinders | A repeatable, low-friction drill loop with configurable mouse feel and grounded champion movement | Aim trainers that model FPS mouse feel, not click-to-move + camera + champion abilities |
| The project owner (primary builder) | A hackable, original codebase forked from DodgeTrainer where grounded movement and custom champion kits can be added without fighting the core | Forking a closed/asset-encumbered online game or rewriting from scratch |
| Casual browser players | Zero-install training break with immediate visual feedback and original champion feel | Ad-hoc browser toys with no structure |

## Value proposition
Train the specific motor skills of grounded lane combat — click-to-move pathing, instant `S` stops, cursor precision, mouse sensitivity and camera comfort, charged hooks, movement-burst spacing, dash-echo stuns, and X-shaped execute timing — in a fast, zero-install browser arena whose visuals, effects, champion, and drills are 100% original and whose forked pure-TS engine makes adding new custom features and champions straightforward.

## In scope (proposed M1 scope for owner review — D-001 Pending)
Only the owner checks these off or edits this section; Gemini 4 Neon proposes.

### Grounded presentation
- [ ] Grounded walking champion on a top-down 2.5D-styled tactical lane/rift ground arena with stone, grass, and river-edge visual grounding, cast foot shadows, and walking gait animation — **proposed**
- [ ] Low-key original ground click indicator for right-click move destinations (subtle ground ring/ping, not copied from any game) — **proposed**
- [ ] Original, unobtrusive lane/rift terrain with clear collision readability and grounded Y-sorting/height cues — **proposed**

### Original champion: Vaelor — Abyssal Harpooner
100% original design, name, silhouette, animations, effects, and audio. Mechanically inspired by the Pyke archetype only; zero Riot/LoL IP (D-002).

- [ ] **Base Movespeed — Tier 1 Boots feel:** ~355 MS equivalent baseline movement speed, tunable in settings/practice; grounded acceleration/deceleration and snappy `S` Stop — **proposed**
- [ ] **`Q` — Tide Harpoon (Tap / Charge Hook):** Hold to charge range (movement slowed while charging, crisp original range indicator); release to fire a piercing hook that pulls the first enemy champion/dummy hit toward the caster. Quick-tap fires a short-range forward skewer with reduced pull/range — **proposed**
- [ ] **`W` — Abyssal Surge (Movespeed + Phantom Dive):** Decaying movement speed burst (+40% MS at cast, decaying over the duration) with a submerged mist/ripple aura and an original camouflage ring indicator — **proposed**
- [ ] **`E` — Phantom Undertow (Dash + Delayed Stun Echo):** Directional dash that leaves a spectral echo behind; after ~0.85s the echo rushes back toward the caster's current position, stunning enemies in its path (line-sweep geometry) — **proposed**
- [ ] **`R` — Deep X Execute (Ground X-Shaped Blink Execute):** Casts a crisp X-shaped ground telegraph at the cursor; after ~0.4s delay it detonates — enemies below the execute HP threshold are executed, the caster blinks to the X center, and a recast reset window opens — **proposed**

### Practice & combat training modes
- [ ] **Hook & Combo Arena:** moving, dodging enemy dummies with execute-threshold HP bars plus incoming skillshots to dodge — **proposed**
- [ ] **Hook Precision Drill:** dedicated Q tap/charge accuracy and pull-positioning practice — **proposed**
- [ ] **E-Flash / Dash-Stun & R-Execute Reset Chain Drill:** repeatable chain practice for E echo stun, R execution, blink-to-center, and reset window timing — **proposed**
- [ ] **Free Practice Sandbox:** open arena with a cooldown reset toggle for testing combos and feel — **proposed**

### Controls, settings, and platform
- [ ] Retain all DodgeTrainer League-style mouse settings: Cursor Scale, Mouse Speed / Sensitivity (pointer-lock virtual-cursor path with transparent unlocked fallback), Camera Move Speed (unlocked/edge-pan), `S` immediate Stop, rebindable hotkeys (default `Q`, `W`, `E`, `R`, `S`), and Hitbox overlay — **proposed**
- [ ] Settings persisted in `localStorage` and live-editable in a Settings modal — **proposed**
- [ ] HUD (run timer, dodge/hit counters, ability cooldowns, charge/execute/reset indicators, current mode), mode selector, and Post-run summary UI (React) — **proposed**
- [ ] 100% original procedural/vector canvas visuals, animations, effects, UI, and synthesized Web Audio SFX — no copied League of Legends, Pyke, Riot Games, or `loldodgegame` animations, sprites, audio, names, or IP (D-002) — **proposed**
- [ ] Pure-TypeScript deterministic fixed-timestep simulation engine (`src/engine/`), fully headless-testable in Vitest, evolving the forked DodgeTrainer baseline — **proposed**
- [ ] Data-driven extension points: projectile registry, drill/mode plugin interface, ability/champion definition registry, settings schema, telemetry/replay recorder hook — **proposed**
- [ ] 60fps+ target on a typical desktop browser — **proposed**

### Proposed M2/M3 extension slots (owner selection in M2+)
These are extension slots the architecture is designed to accept; the owner picks and prioritizes which become features in M2/M3.

1. **Additional Original Champions** — new 100% original kit definitions (hook, dash, zone, execute variants).
2. **Enemy Skillshot Pressure & Telemetry** — richer enemy skillshot patterns, reaction-time stats, and accuracy/chain telemetry.
3. **Replay & Slow-Mix Review** — 3-second slow-motion whiff/execute review using the engine snapshot hook.
4. **Custom Drill / Pattern Editor** — JSON import/export for owner-authored dummy and skillshot patterns.
5. **Training Playlists & Shareable Drill Codes** — ordered drill playlists and shareable encoded definitions (no backend).

## Out of scope
- **Copied or derived League of Legends / Pyke / Riot Games / `loldodgegame` IP** — no animations, sprites, audio, champion/ability names, icons, fonts, or UI art from those sources. Pyke is mechanical inspiration only; all visuals/effects/names must be 100% original (D-002, non-negotiable).
- **Application implementation before owner plan approval (M0 gate)** — D-001 is Pending; forked DodgeTrainer `src/` stays as inherited baseline until explicit owner approval.
- **Backend, accounts, cloud saves, or leaderboards** — all state stays in the browser (`localStorage` for settings/high scores only). Reason: zero-operations, offline-first, no server/credentials to manage.
- **Monetization, payments, or paid services** — no billing changes or paid API usage.
- **Real-time multiplayer or matchmaking.**
- **Native desktop/mobile app packaging** — browser web app only (touch input not a target).
- **Non-original asset pipeline** (e.g., importing Riot/LoL/Pyke asset packs) — prohibited.
- **Anti-cheat / account-bound scoring** — not applicable without accounts.

## Success metrics
| Metric | Baseline | Target | How measured |
| --- | --- | --- | --- |
| Frame rate on typical desktop browser | TBD | >= 60 fps sustained during baseline drills | Performance harness + manual DevTools FPS check |
| Base movespeed feel | TBD | ~355 MS Tier 1 boots equivalent, tunable; movement orders applied within next simulation tick | Deterministic engine unit test + manual check |
| `S` Stop correctness | TBD | Velocity zeroed and queued orders cleared on the same tick | Vitest engine test |
| `Q` hook accuracy/pull | TBD | Charge scales range with slow while charging; release hook pulls first enemy hit; tap skewer lands short-range | Vitest engine tests |
| `W` burst profile | TBD | +40% MS decaying over duration with visible aura/ring indicator | Vitest engine test + visual check |
| `E` echo stun | TBD | Dash then spectral echo returns after ~0.85s, stunning enemies along line-sweep path | Vitest geometry tests |
| `R` X execute | TBD | X-shaped telegraph (~0.4s) executes below-threshold enemies, blinks to center, opens reset window | Vitest geometry/threshold tests |
| Grounded visual quality | TBD | Walking gait, foot shadows, grounded terrain, low-key click indicator; no floating-blob feel | Manual review + headless browser screenshots |
| Simulation determinism | TBD | Identical seed + input script -> identical state hash | Vitest headless replay test |
| Zero-IP compliance | TBD | 100% original procedural/vector visuals, names, audio; independent review finds no copied assets/IP | Independent review checklist (D-002) |
| Headless engine test coverage | TBD | Core movement/Stop/kit/dummy/execute paths covered in Vitest | Test run output |

## Constraints and assumptions
- **Constraints**:
  - Browser-based, client-side only; no backend, no accounts, no secrets.
  - Zero third-party IP: strictly no copied League of Legends, Pyke, Riot Games, or `loldodgegame` animations, sprites, audio, champion/ability names, or assets (D-002).
  - Grounded walking champion and Tier 1 boots ~355 MS movement baseline (D-004).
  - Original Q hook, W movespeed, E dash + delayed stun echo, R X execute kit contract (D-004).
  - League-style controls/mouse feel retained: right-click click-to-move with low-key ground click indicator, `S` = Stop, cursor scale, mouse speed/sensitivity, camera move speed, customizable hotkeys, Hitbox overlay (D-004).
  - Deterministic fixed-timestep simulation decoupled from rendering (D-003).
  - Plan-first gate: no application implementation until the owner approves (D-001).
  - Living plan cap: `plan.md` <= 120 lines / 6 KB.
  - No paid overages without explicit owner approval.
- **Assumptions** (owner to confirm):
  - M1 ships as a local browser app run via Vite (no hosting decision yet).
  - Pointer Lock is acceptable as the primary precise mouse-speed path, with an unlocked fallback for browsers/contexts where Pointer Lock is unavailable.
  - "Tier 1 boots" maps to a ~355 MS baseline tuned for feel, exposed as a tunable practice setting rather than a hard-coded constant.
  - Ability timings in D-004 (W +40% decaying; E echo ~0.85s; R delay ~0.4s) are starting values tunable in practice mode.
  - The owner will select M2/M3 extension slots after M1 approval/playtest.

## Risks
| Risk | Impact | Mitigation | Owner |
| --- | --- | --- | --- |
| Accidental IP mimicry of Pyke/League in visuals/names/audio | H | D-002 review gate; original name Vaelor — Abyssal Harpooner; original procedural art/SFX only; independent zero-IP audit | Gemini 4 Neon / reviewer |
| Forked DodgeTrainer code drifts from RiftDodge needs | M | Treat inherited baseline as a starting point; M1 tasks explicitly own engine/render/input/UI evolution with tests | Worker + reviewer |
| Abilities feel floaty or visually detached from ground | M | Grounded movement contract: foot shadows, gait animation, terrain, low-key click indicator, Y-sorting cues | Frontend worker + reviewer |
| Charged-hook / echo / X-geometry edge cases | M | Pure-TS deterministic geometry with targeted Vitest suites for charge scaling, pull, echo sweep, X rect intersection, execute threshold | Worker + reviewer |
| Pointer Lock browser limitations (user gesture, Esc handling, unsupported contexts) | M | Transparent unlocked fallback + explicit browser-limitation notice; settings still persist | Worker + reviewer |
| Non-deterministic simulation (frame-rate coupling) | M | Fixed-timestep engine, seeded RNG, headless Vitest replay hash tests | Worker + reviewer |
| Scope creep into many champions/modes before M1 is solid | M | M1 scope frozen above; extra champions/modes explicitly M2/M3 and owner-selected | Owner / Gemini 4 Neon |
| Performance drops below 60fps with many projectiles/VFX | M | Object pooling, canvas batching, projectile/VFX caps, perf check in M1 | Worker + reviewer |

## Open questions
| # | Question | Owner of answer | Status |
| --- | --- | --- | --- |
| 1 | Approve the proposed M1 scope above (D-001)? | Owner | Open |
| 2 | Confirm the starting kit timings/constants (W +40% decay, E ~0.85s echo, R ~0.4s X delay, R reset window) and ~355 MS baseline? | Owner | Open |
| 3 | Confirm Pointer Lock + unlocked fallback is the accepted mouse-speed approach (D-004)? | Owner | Open |
| 4 | Which M2/M3 extension slot(s) should be prioritized first after M1? | Owner | Open |
| 5 | Any preference on hosting/deployment target for later releases (M1 is local-only)? | Owner | Open |

## Approval
- Plan presented on: TBD (pending manager handoff to owner)
- Owner approval: Pending (do not implement until approved)
- Recorded in: `docs/DECISIONS.md` (D-001) and `docs/HANDOFF.md`
