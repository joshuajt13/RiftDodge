# RiftDodge

> Engineering OS v1.0 project. Never invent project facts — if something is unknown, write `TBD` and log it as an open question in `docs/HANDOFF.md`.

## What this is
RiftDodge is an original, browser-based grounded lane-combat and skillshot training game forked from DodgeTrainer. The champion walks on the ground in a top-down, 2.5D-styled lane/rift arena (stone, grass, and river-edge grounding, cast foot shadows, walking gait animation, and a low-key ground click indicator) while practicing an original Pyke-inspired champion kit: **Vaelor — Abyssal Harpooner** with `Q` Tide Harpoon, `W` Abyssal Surge, `E` Phantom Undertow, and `R` Deep X Execute.

It keeps DodgeTrainer's League-style input fidelity — right-click (and hold/drag) to move, `S` to immediately Stop, League-style mouse settings (cursor scale, mouse speed/sensitivity with pointer lock + fallback, camera move speed, customizable hotkeys) — with a base movement speed tuned to the **Tier 1 boots** feel (~355 MS). All visuals, animations, names, audio, and effects are 100% original; the Pyke archetype is mechanical inspiration only, with zero Riot/LoL IP.

## Status
- Phase: Plan awaiting owner approval
- Milestone: M0 — plan approval
- Approval: PENDING (D-001) — implementation is strictly blocked until explicit owner approval
- Approved scope: none yet — see `docs/HANDOFF.md`
- Inherited baseline: forked DodgeTrainer `src/`, `tests/`, `scripts/`, and tooling config are present as baseline only; no new RiftDodge application code has been written
- Product owner: Josh (Owner)
- Manager: Gemini 4 Neon — architecture, planning, final review; delegates **all** execution via Paseo
- Workers: execute only their assigned scope; no subdelegation

### Active stack (inherited from DodgeTrainer, D-003)
- TypeScript + Vite + React
- Decoupled HTML5 2D Canvas simulation engine (`src/engine/`) for deterministic, headless tests
- Vitest for headless unit/simulation tests; `tsc --noEmit` for type checks
- `paseo.json` exposes 5 real scripts: `dev`, `test`, `typecheck`, `build`, `check-plan`

### Champion kit at a glance (M1 target, D-004)
| Key | Ability | Role |
| --- | --- | --- |
| Base | Grounded walking | Tier 1 boots feel (~355 MS), foot shadows + walking gait |
| `Q` | Tide Harpoon | Tap or charge hook; fire a piercing hook that pulls the first enemy hit toward you |
| `W` | Abyssal Surge | Decaying movement speed burst (+40% MS) with submerged mist/ripple aura and camouflage ring |
| `E` | Phantom Undertow | Directional dash leaving a spectral echo that rushes back after ~0.85s, stunning enemies in its path |
| `R` | Deep X Execute | Ground X-shaped telegraph; after ~0.4s, executes enemies below threshold, blinks you to the X center, opens a recast reset window |

## Startup checks (every agent, every session)
1. Read `~/.codex/AGENTS.md` (global Engineering OS rules).
2. Read this repository's `AGENTS.md` (project rules).
3. Read `docs/HANDOFF.md` — current state, approval status, next action.
4. Read `plan.md` — the short living plan.
5. Confirm your assignment exists in `docs/TASKS.md` with scope, acceptance criteria, and a named verification agent.
6. Confirm no credentials are needed beyond referenced environment variable names. Stop and escalate if a secret would be exposed.

## Documents
| File | Purpose |
| --- | --- |
| `docs/OWNER-REQUEST.md` | Verbatim owner fork request and key constraints (source input — preserved untouched) |
| `plan.md` | Short living plan (fixed H2 sections, 120-line / 6 KB caps) |
| `docs/PRODUCT.md` | Problem, users, value, grounded arena/champion scope, success metrics |
| `docs/ARCHITECTURE.md` | How RiftDodge evolves the forked engine, renderer, input, and UI |
| `docs/ROADMAP.md` | Milestones M0–M3, releases, sequencing, deferrals |
| `docs/DECISIONS.md` | Decision records (including owner scope approvals) |
| `docs/TASKS.md` | Task assignments, parallel ownership, dependencies, acceptance, evidence |
| `docs/TESTING.md` | Test strategy, independent verification, evidence, release gates |
| `docs/HANDOFF.md` | Live state, approval gate, blockers, releases, agent handoffs |

## Plan-first rule
"Start a project" means prepare the folder and these documents, present a plain-language plan to the owner, and **stop**. No application implementation before the owner explicitly approves. Approval is recorded in `docs/HANDOFF.md` and `docs/DECISIONS.md` (D-001); it is never inferred from setup, silence, or another project. RiftDodge begins at **M0 — plan approval** with the forked DodgeTrainer code left untouched as baseline.

## Ground rules
- The owner controls scope. Anything outside `docs/PRODUCT.md` in-scope section needs owner approval first.
- **100% original visuals/animations/audio**: strictly no copied League of Legends, Pyke, Riot Games, or `loldodgegame` animations, sprites, audio, champion names, or other IP. Pyke is mechanical inspiration only (D-002).
- Preserve `docs/OWNER-REQUEST.md` untouched as source input.
- Gemini 4 Neon plans and reviews; execution is delegated to workers through Paseo. Astra is a specialist worker and independent reviewer only.
- Workers stay inside their assigned task, report evidence, and do not message other agents or external parties.
- Preserve existing work; never overwrite files without explicit approval.
- No subdelegation, external sends, billing changes, paid overages, bypassing safeguards, or credential exposure.
- No placeholder tests that falsely pass — omit unconfigured scripts or make them fail loudly until configured.

## Quick start
```sh
# Verify the living plan satisfies Engineering OS limits:
python3 scripts/check-plan.py

# Or via the Paseo script alias (configured in paseo.json):
#   "check-plan": "python3 scripts/check-plan.py"

# M0 gate: do NOT start RiftDodge application implementation until the owner approves the plan (D-001).
# After approval: M1 grounded arena, walking champion, and Q/W/E/R kit implementation begins.
```
