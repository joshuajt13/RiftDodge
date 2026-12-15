# Tasks — RiftDodge

Status values: `Backlog` · `Ready` · `In progress` · `Blocked` · `In verification` · `Done`.

## Rules
- One owner agent per task. No subdelegation.
- A task is `Ready` only when scope, requirements, acceptance criteria, and a verification agent are filled in.
- The verification agent must be a **different agent** from the implementer.
- Dependencies must be `Done` before a dependent task starts, unless noted as safely parallel.
- Evidence is required before `In verification`; verification evidence before `Done`.
- Only Gemini 4 Neon assigns; only the owner changes approved scope.
- M0 hard gate: **no new RiftDodge application implementation starts until D-001 (owner plan approval) is Accepted** in `docs/DECISIONS.md` and `docs/HANDOFF.md`. D-001 is **Pending**; T-002..T-006 are blocked. The forked DodgeTrainer `src/`, `tests/`, and configs remain inherited baseline only.

## Task board
| ID | Title | Owner agent | Parallel group | Depends on | Status |
| --- | --- | --- | --- | --- | --- |
| T-001 | M0 Fork & Plan Tailoring | DeepSeek V4.1 Flash High (Project Fork & M0 Planning Worker, `thinkingOptionId: "high"`) | A | — | In verification — awaiting independent verification by GPT-6.3 Astra |
| T-002 | M1 Grounded Arena, Terrain & Walking Champion Presentation | DeepSeek V4.1 Flash High (manager may assign Claude Sonnet 5.5 for renderer/UI depth) | B | T-001, D-001 approval | Blocked — awaiting D-001 owner approval |
| T-003 | M1 Pure-TS Champion Kit Engine (Q/W/E/R + Dummies + Execute) | DeepSeek V4.1 Flash High | B | T-001, D-001 approval | Blocked — awaiting D-001 owner approval |
| T-004 | M1 League-Style Input, Ability Inputs & Mouse Settings | DeepSeek V4.1 Flash High | B | T-001, D-001 approval | Blocked — awaiting D-001 owner approval |
| T-005 | M1 Canvas Renderer, VFX/Audio & RiftDodge UI/HUD | Claude Sonnet 5.5 (frontend/UI specialist; manager may assign DeepSeek V4.1 Flash High in swarm) | B | T-002, T-003, T-004 | Blocked — awaiting D-001 owner approval |
| T-006 | M1 Automated Verification Suite & Headless Playtest | DeepSeek V4.1 Flash High | B | T-002, T-003, T-004, T-005 | Blocked — awaiting D-001 owner approval |

## Task details

### T-001 — M0 Fork & Plan Tailoring
- Owner: DeepSeek V4.1 Flash High (Project Fork & M0 Planning Worker)   Parallel group: A   Depends on: —
- Status: **In verification — awaiting independent verification by GPT-6.3 Astra**
- Scope: fork and documentation only — copy DodgeTrainer to `/Users/joshtamayo/Documents/RiftDodge` excluding `.git`, `node_modules`, `dist`; fresh `git init -b main`; register Paseo project; tailor `README.md`, `AGENTS.md`, `docs/OWNER-REQUEST.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/TASKS.md`, `docs/TESTING.md`, `docs/HANDOFF.md`, `plan.md`. No new application code in `src/` or `tests/`.
- Requirements:
  - Do not modify any files inside `/Users/joshtamayo/Documents/DodgeTrainer`.
  - Forked `src/` remains inherited DodgeTrainer baseline; no new RiftDodge application code before D-001 owner approval.
  - Store owner's verbatim fork request in `docs/OWNER-REQUEST.md`; preserve it untouched going forward.
  - Tailor all docs for RiftDodge: grounded walking character on lane/rift terrain, Vaelor — Abyssal Harpooner with Q Tide Harpoon / W Abyssal Surge / E Phantom Undertow / R Deep X Execute, Tier 1 boots ~355 MS feel, 100% original art/names/audio zero IP, League-style controls/mouse settings + `S` Stop + low-key ground click indicator.
  - Fresh decisions D-001 (Pending — implementation blocked), D-002 (zero-IP policy), D-003 (forked Vite+React+TS+Canvas architecture), D-004 (movement/kit contract).
  - Milestones M0 current, M1 grounded arena + walking champion + full kit + dummies with execute thresholds, M2 drills/combo chains/enemy pressure/telemetry, M3 additional champions/replay/polish.
  - `plan.md` exact H2 sections `## Goal`, `## Current State`, `## Next Steps`, `## Last Updated`, <= 100 lines and <= 6144 bytes, dated 2026-12-15.
  - `docs/HANDOFF.md` states Phase `Plan awaiting owner approval`, Milestone `M0 — plan approval`, Owner approval gate `PENDING — implementation blocked` (D-001), and includes the 7-point plain-language plan.
- Acceptance criteria:
  - Fork exists at `/Users/joshtamayo/Documents/RiftDodge` with fresh git repo on `main`, no commits/pushes, and Paseo registration recorded.
  - Zero changes in `/Users/joshtamayo/Documents/DodgeTrainer`.
  - No angle-bracket template placeholders remain in tailored docs.
  - `python3 scripts/check-plan.py` exits 0 with no warnings.
  - All docs agree on project identity, milestones M0–M3, tasks T-001..T-006, decisions D-001..D-004, and the pending approval gate.
  - T-002..T-006 are `Blocked — awaiting D-001 owner approval` with named independent verifier GPT-6.3 Astra.
- Verification: agent **GPT-6.3 Astra (`specialist-engineer`, independent verifier)** via `docs/TESTING.md`; checks: fork/diff inspection, placeholder audit, cross-doc consistency review, Paseo registration check, and `python3 scripts/check-plan.py` re-run.
- Evidence (2026-12-15): Fork copied excluding `.git`/`node_modules`/`dist`; fresh `git init -b main` at `/Users/joshtamayo/Documents/RiftDodge`; Paseo project created (`prj_8ffee98d5bec702c`, RiftDodge, git, `/Users/joshtamayo/Documents/RiftDodge`); all tailored docs written; no new application code; `python3 scripts/check-plan.py` exit 0 (`OK: ./plan.md (35 lines, 2857 bytes)`).
- Out of scope: any new application source code, dependencies, tests, `paseo.json` script changes, owner approval inference.
- Blockers: none; awaiting independent verification.

### T-002 — M1 Grounded Arena, Terrain & Walking Champion Presentation
- Owner: DeepSeek V4.1 Flash High (manager may assign Claude Sonnet 5.5 for renderer/UI depth)   Parallel group: B   Depends on: T-001, D-001 approval
- Status: **Blocked — awaiting D-001 owner approval**
- Scope: grounded arena/terrain and walking champion presentation — `src/render/` terrain + character renderer evolution, grounded movement presentation contract, and `src/components/CharacterPreviewCanvas.tsx`; no engine rules duplicated in render.
- Requirements:
  - Top-down 2.5D-styled lane/rift terrain with stone/grass/river-edge grounding, clear arena bounds, Y-sorted ground cues; 100% procedural original art (D-002).
  - Grounded walking champion (Vaelor — Abyssal Harpooner) with walking gait animation, cast foot shadows, directional facing, lean/stride tied to movement speed; no floating-blob presentation.
  - Low-key original ground click indicator for right-click move/hold/drag destinations.
  - Renderer reads engine state through a decoupled interface; no engine rules duplicated.
  - Champion preview reflects the original Vaelor design.
- Acceptance criteria:
  - Production build and typecheck pass after approval.
  - Headless browser screenshots/checks confirm terrain, walking gait, foot shadows, and click indicator render with no console/page errors.
  - Zero-IP asset audit finds no copied or derivative assets/names.
- Verification: agent **GPT-6.3 Astra (`specialist-engineer`)** via `docs/TESTING.md`; checks: build/typecheck/test re-run, renderer/engine decoupling review, zero-IP audit, screenshot evidence review.
- Evidence: to be attached by implementer and Astra.
- Out of scope: engine mechanics, ability rules, input listeners, M2 drills/replay.

### T-003 — M1 Pure-TS Champion Kit Engine (Q/W/E/R + Dummies + Execute)
- Owner: DeepSeek V4.1 Flash High   Parallel group: B   Depends on: T-001, D-001 approval
- Status: **Blocked — awaiting D-001 owner approval**
- Scope: pure TypeScript engine — `src/engine/` (grounded movement, ability state machines, dummy entities, execute thresholds, collision geometry, mode/skillshot spawners) and engine tests under `tests/`; no DOM, Canvas, React, or browser globals.
- Requirements:
  - Grounded movement model with right-click move orders and queued order support; base movespeed default ~355 MS (Tier 1 boots feel), tunable; immediate `S` Stop clears velocity and queued orders on the same tick (D-004).
  - Q Tide Harpoon: tap vs hold/charge; slowed while charging; charge scales range; piercing hook pulls first enemy hit toward caster; tap fires short-range skewer; deterministic swept collision.
  - W Abyssal Surge: +40% decaying movespeed buff timer with active intensity exposed for aura/ring rendering.
  - E Phantom Undertow: directional dash + delayed spectral echo (~0.85s) returning to caster's current position with line-sweep stun collision.
  - R Deep X Execute: X-shaped telegraph (~0.4s) from two crossed rectangles; detonation executes enemies at/below HP threshold, blinks caster to X center, opens recast reset window.
  - Enemy dummies with HP, max HP, execute threshold, movement/dodge hooks; seeded determinism for tests; friendly fire/one-hit-per-cast guards for echo/hook.
  - Data-driven mode/champion/ability extension surface.
- Acceptance criteria:
  - Engine has zero imports from React/DOM/Canvas modules.
  - Vitest suite covers movement, queued-order clearing, immediate `S` Stop, Tier-1-boots speed, Q charge/tap/pull, W buff profile, E dash/echo delay/stun geometry, R X-geometry/execute threshold/blink/reset window, seeded determinism, with meaningful assertions.
  - `npm run typecheck` and `npm run test` pass after approval.
  - No copied IP, names, or assets.
- Verification: agent **GPT-6.3 Astra (`specialist-engineer`)** via `docs/TESTING.md`; checks: independent re-run of typecheck + Vitest, code review for determinism/purity/no-IP, coverage of required behaviors.
- Evidence: to be attached by implementer and Astra.
- Out of scope: rendering, input listeners, React UI, persistence, browser integration.

### T-004 — M1 League-Style Input, Ability Inputs & Mouse Settings
- Owner: DeepSeek V4.1 Flash High   Parallel group: B   Depends on: T-001, D-001 approval
- Status: **Blocked — awaiting D-001 owner approval**
- Scope: input and settings modules — `src/input/`, `src/settings/`, and tests; wiring contract exported for T-005 UI.
- Requirements:
  - Retain right-click move/hold/drag, `S` immediate Stop, Pointer Lock virtual cursor + unlocked fallback, Cursor Scale, Mouse Speed/Sensitivity, Camera Move Speed, rebindable hotkeys, `localStorage` persistence with validation/clamping and corrupt-storage fallback.
  - Add ability inputs: Q press/hold/release (tap vs charge), W/E/R press, R recast within reset window; default hotkeys `Q`, `W`, `E`, `R`, `S` with conflict handling.
  - Add settings for base movespeed tuning (~355 MS default), cooldown-reset toggle (Free Practice Sandbox), hitbox overlay toggle.
  - Original hotkey defaults; no League asset/name copying.
- Acceptance criteria:
  - Unit tests cover right-click move mapping, `S` immediate stop, Q hold/release/tap mapping, W/E/R dispatch, cursor scale/sensitivity/camera speed, hotkey remapping/conflicts, settings round-trip + corrupt-data fallback.
  - `npm run typecheck` and `npm run test` pass after approval.
  - No direct DOM coupling in pure settings/mapping helpers.
- Verification: agent **GPT-6.3 Astra (`specialist-engineer`)** via `docs/TESTING.md`; checks: independent test re-run, settings persistence review, pointer-lock/fallback and ability input design review, no-IP review.
- Evidence: to be attached by implementer and Astra.
- Out of scope: Canvas rendering, engine internals, full settings modal styling (T-005), analytics/replay.

### T-005 — M1 Canvas Renderer, VFX/Audio & RiftDodge UI/HUD
- Owner: Claude Sonnet 5.5 (frontend/UI; manager may reassign DeepSeek V4.1 Flash High in swarm)   Parallel group: B   Depends on: T-002, T-003, T-004
- Status: **Blocked — awaiting D-001 owner approval**
- Scope: ability VFX, audio, and UI — `src/render/` ability/VFX evolution, `src/audio/sfx.ts`, `src/components/` (App/HUD/MainMenu/SettingsDrawer/GameOverModal/Icons), and UI tests under `tests/`.
- Requirements:
  - 100% original procedural Canvas VFX and synthesized Web Audio SFX for Q charge/range/hook pull, W mist/ripple aura + camouflage ring, E dash/spectral echo trail, R X telegraph/execute/blink/reset; no copied League/Pyke/`loldodgegame` assets (D-002).
  - RiftDodge HUD: timer, dodge/hit counters, ability cooldown/charge/execute/reset states, current mode; original Vaelor preview; Settings drawer with all retained mouse settings plus movespeed tuning, cooldown reset toggle, hitbox overlay.
  - Practice modes selectable: Hook & Combo Arena, Hook Precision Drill, E-Flash/Dash-Stun & R-Execute Reset Chain Drill, Free Practice Sandbox (cooldown reset toggle).
  - Post-run summary with restart; keyboard accessibility; responsive layout; pointer-lock fallback messaging.
- Acceptance criteria:
  - Production build and typecheck pass after approval.
  - UI/component tests cover settings read/write, mode selection, ability HUD states, and post-run summary with real assertions.
  - Headless browser smoke check confirms grounded scene, Q/W/E/R feedback, dummies with execute-threshold HP bars, `S` stop, and settings apply live.
  - Zero-IP asset audit finds no copied or derivative assets.
- Verification: agent **GPT-6.3 Astra (`specialist-engineer`)** via `docs/TESTING.md`; checks: build/typecheck/test re-run, renderer/engine decoupling review, zero-IP audit, headless browser evidence review.
- Evidence: to be attached by implementer and Astra.
- Out of scope: engine mechanics, new projectile patterns, M2/M3 features, analytics/replay.

### T-006 — M1 Automated Verification Suite & Headless Playtest
- Owner: DeepSeek V4.1 Flash High   Parallel group: B   Depends on: T-002, T-003, T-004, T-005
- Status: **Blocked — awaiting D-001 owner approval**
- Scope: verification tooling and tests — `tests/`, headless browser playtest helper, and automated zero-IP audit; may add tests but must not weaken implementation boundaries.
- Requirements:
  - Consolidate Vitest tests covering Q charge/hook pull, W movespeed buff, E dash + delayed echo stun geometry, R X-hitbox + execute threshold + reset window, Tier-1-boots ~355 MS speed, `S` Stop, dummies with execute thresholds, settings persistence, and hotkey remapping.
  - Add an automated zero-IP asset audit check that scans tracked files/strings for forbidden copied names/assets and fails loudly on violations.
  - Headless browser playtest (headless Chrome or equivalent) verifying load, grounded scene render, right-click move, `S` stop, Q/W/E/R activation, and mode/settings flows with zero console/page errors.
  - No placeholder tests that pass without asserting anything; no unconfigured/fake scripts in `paseo.json`.
- Acceptance criteria:
  - Single headless verification flow passes from a clean state and fails on injected regressions (demonstrated for at least stop behavior and one ability test).
  - Test run reports real pass counts; coverage spans every M1 acceptance behavior.
  - `paseo.json` scripts remain real and passing; no unconfigured stub scripts remain.
- Verification: agent **GPT-6.3 Astra (`specialist-engineer`)** via `docs/TESTING.md`; checks: clean-state re-run of full verification, mutation/regression check, audit script review, headless playtest log review.
- Evidence: to be attached by implementer and Astra.
- Out of scope: new gameplay features, UI redesign, M2/M3 features, release packaging.

## Parallel ownership
| Group | Tasks | Shared surface | Coordination |
| --- | --- | --- | --- |
| A | T-001 | M0 documentation, `plan.md`, fork setup | Single M0 planning worker; GPT-6.3 Astra independently verifies |
| B | T-002..T-006 | `src/` module contracts, `tests/`, `paseo.json` | Only after D-001 approval and T-001 Done; file-disjoint swarm where safe; T-002/T-003/T-004 first, then T-005 after T-002/T-003/T-004, then T-006; no two agents edit the same file |

## Definition of done
Requirements met · acceptance criteria demonstrated · independent verification passed · evidence linked · docs updated · no new secrets or bypasses · handoff notes written.

## Escalation
Blocked more than one cycle, or a needed change outside scope -> report to Gemini 4 Neon with the blocker and options. Never self-approve scope changes.
