# Handoff — RiftDodge

Live state for the next agent or the owner. Update after every meaningful step.

## Current state
- Phase: **D-010 Completed & Verified (release 0.7.0)** — Far minion spawns, minion HP bars removed, and fog-of-war ambushers Ironclad Dredger (`dredger`, mechanical brass `grab_arm`) & Mist Stalker (`stalker`, coastal hunting `spear`) (100% original per D-002), GPT-6.3 Astra PASS (46/46 Vitest)
- Approval: **APPROVED (D-001, 2026-12-15)** — owner verbatim: "yes push it, and the yes the plan is approved and can be built and please upload to github pages for my playtest"; D-010 Approved (2026-12-20), Completed & Verified
- Last updated: 2026-12-20 (D-010 wrap-up & deploy)
- Milestone: **M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages**; **D-005 Complete**; **D-006 Completed & Verified**; **D-007 Completed & Verified** (release 0.4.0); **D-008 Completed & Verified** (release 0.5.0; 220 MS + 0.18s insta-kill Q); **D-009 Completed & Verified** (release 0.6.0; compact HUD, no-scroll single-screen menu, enemy aggro chase + contact pressure, fiery flame-pillar `aoe_ring`, bigger/slower blazing fireball `bolt`); **D-010 Completed & Verified** (release 0.7.0; far minion spawns, no minion HP bars, fog-of-war ambushers Ironclad Dredger & Mist Stalker)
- Live URL: **https://joshuajt13.github.io/RiftDodge/**
- GitHub repo: `joshuajt13/RiftDodge` (public, `main`)
- Verification: **GPT-6.3 Astra PASS on D-009** — typecheck exit 0, **40/40 Vitest tests**, build exit 0, `check-plan.py` exit 0; prior D-008 PASS (36/36 Vitest) and D-007 zero-IP source audit PASS
- Deploy: `.github/workflows/deploy-pages.yml` (inherited from DodgeTrainer fork) → GitHub Pages workflow build type; `vite.config.ts` `base: './'`
- Done and verified: M1/M2 playtest build implemented across grounded arena, walking Vaelor + Q/W/E/R kit, execute-threshold dummies, training drills, League-style controls/settings, pure-TS engine + headless tests; D-005 reworked Q to instant linear skillshot `Tide Bolt` (no charge/pull, stops on first enemy hit, refunds 1.0s active cooldowns on hit) and R `Deep X Execute` to 1-shot any alive dummy in the X hitbox regardless of HP (retains telegraph, blink-to-center, recast reset window); D-007 full drowned bay-harbor & spectral sea-green overhaul; D-008 recalibrated base movespeed to `TIER1_BOOTS_SPEED = 220` world px/s, `Q_MAX_COOLDOWN = 0.18`s, and Q insta-kills any alive dummy on hit while keeping nearest-hit stopping and 1.0s W/E/R cooldown refund; D-009 compact HUD, single-screen no-scroll Main Menu with `ENTER HARBOR` visible, enemy screen-detection aggro chase with contact pressure in active combat modes, fiery flame-pillar `aoe_ring`, and bigger/slower blazing fireball `bolt` (100% original procedural art per D-002); verified by GPT-6.3 Astra PASS (40/40 Vitest); committed and published to GitHub Pages
- Fork path: `/Users/joshtamayo/Documents/RiftDodge`
- Paseo registration: **registered** — project `prj_8ffee98d5bec702c`, name `RiftDodge`, kind `git`, path `/Users/joshtamayo/Documents/RiftDodge`
- Blockers: none

## Owner approval gate
- Status: **APPROVED (D-001, 2026-12-15)** — implementation, commit/push, and GitHub Pages deploy authorized
- Owner directive verbatim: > "yes push it, and the yes the plan is approved and can be built and please upload to github pages for my playtest"
- Approved scope: full M1/M2 playtest build (grounded lane/rift arena, walking Tier-1-boots Vaelor with Q/W/E/R kit, dummies with execute thresholds, training drills, retained League-style controls, pure-TS engine + headless tests) plus GitHub Pages deployment for owner playtest
- Approval recorded in: `docs/DECISIONS.md` D-001 Approved (2026-12-15); D-002 zero-IP policy Accepted; D-003/D-004 Accepted (2026-12-15, under D-001)
- Gate rule: Explicit owner approval has been received and recorded. Any future scope changes still require a new decision entry in `docs/DECISIONS.md`; never infer approval from setup or silence.

## 7-point plain-language plan for the owner
1. **Fresh RiftDodge project from DodgeTrainer:** a new sibling repo at `/Users/joshtamayo/Documents/RiftDodge` with the forked code kept as a starting baseline and a fresh git history; DodgeTrainer itself is left untouched. Paseo project is registered (`prj_8ffee98d5bec702c`).
2. **Grounded lane/rift arena:** replace the floating/abstract presentation with a top-down 2.5D-style stone/grass/river-edge ground arena, a walking champion with gait animation and cast foot shadows, and a low-key original ground click indicator for right-click movement.
3. **Original Pyke-inspired champion — Vaelor — Abyssal Harpooner:** 100% original name, art, animations, and audio (Pyke is mechanical inspiration only). Full kit:
   - `Q` Tide Harpoon — quick-tap short-range skewer or hold to charge range (slowed while charging with a crisp range indicator), release to fire a piercing hook that pulls the first enemy hit toward you.
   - `W` Abyssal Surge — decaying +40% movement speed burst with a submerged mist/ripple aura and camouflage ring indicator.
   - `E` Phantom Undertow — directional dash that leaves a spectral echo which rushes back after ~0.85s, stunning enemies in its path.
   - `R` Deep X Execute — crisp X-shaped ground telegraph at the cursor; after ~0.4s it detonates, executing enemies below the HP threshold, blinking you to the X center, and opening a recast reset window.
4. **Tier 1 boots feel + League-style controls:** base movespeed tuned to ~355 MS (Tier 1 boots feel, tunable in settings/practice); keep right-click (and hold/drag) movement, `S` immediate Stop, Cursor Scale, Mouse Speed/Sensitivity with pointer lock + fallback, Camera Move Speed, rebindable hotkeys (Q/W/E/R/S), hitbox overlay, and `localStorage` persistence.
5. **Training modes:** Hook & Combo Arena (moving dodging dummies with execute-threshold HP bars plus incoming skillshots), Hook Precision Drill, E-Flash/Dash-Stun & R-Execute Reset Chain Drill, and Free Practice Sandbox with a cooldown reset toggle.
6. **100% original visuals and audio, zero IP:** every visual, animation, effect, name, and sound is procedural/original; strictly no copied League of Legends, Pyke, Riot Games, or `loldodgegame` assets, animations, sounds, or names. Automated zero-IP audit plus independent review gate this.
7. **Execution path after approval:** M1 grounded arena + walking Vaelor + full Q/W/E/R kit + enemy dummies with execute thresholds; M2 training drills, E-blink/combo chains, enemy skillshot pressure, and telemetry; M3 additional original champions, replay, and polish. Each milestone is built by a parallel swarm and independently verified by GPT-6.3 Astra before the next. Nothing is implemented until the owner explicitly approves.

## Work in progress

- None.

## Completed and verified
| Task | Verifier | Date | Evidence |
| --- | --- | --- | --- |
| T-001 M0 Fork & Plan Tailoring | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-15 | Fork, git init, Paseo registration, tailored docs, approval sync, `check-plan.py` exit 0 |
| M1/M2 Full Playtest Build + GitHub Pages | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-15 | **PASS** — typecheck exit 0, 33/33 Vitest tests, build exit 0, 0 console/page/404/external errors in headless Chrome, all Q/W/E/R/S/RMB/Settings/Escape checks verified; committed and pushed to `joshuajt13/RiftDodge`; Pages workflow deployed |
| D-005 — Q Tide Bolt instant linear skillshot + R Deep X Execute 1-shot | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-16 | **PASS** — typecheck exit 0, 34/34 Vitest tests, build exit 0, `check-plan.py` exit 0; committed/pushed to `main` and deployed to GitHub Pages |
| D-006 — Zero Cooldowns toggle + auto-attack Q cooldown (0.75s) | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-16 | **PASS** — typecheck/build/check-plan exit 0, 36/36 Vitest tests; release 0.3.0 |
| D-007 — Full drowned bay-harbor & spectral sea-green ocean overhaul (100% original) | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-16 | **PASS** — typecheck exit 0, 36/36 Vitest tests, build exit 0, `check-plan.py` exit 0, zero-IP source audit PASS; release 0.4.0 |
| D-008 — Tier 1 boots speed recalibration (220 MS) & Q near-instant (0.18s) insta-kill bolt | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-19 | **PASS** — typecheck exit 0, 36/36 Vitest tests, build exit 0, `check-plan.py` exit 0; release 0.5.0 |
| D-009 — Compact HUD, single-screen no-scroll menu, enemy aggro chase, and fireball/flame-pillar VFX | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-19 | **PASS** — typecheck exit 0, 40/40 Vitest tests, build exit 0, `check-plan.py` exit 0; release 0.6.0 |
| D-010 — Far minion spawns, no minion HP bars, fog-of-war ambushers (Ironclad Dredger & Mist Stalker) | GPT-6.3 Astra (`specialist-engineer`) | 2026-12-20 | **PASS** — typecheck exit 0, 46/46 Vitest tests, build exit 0, `check-plan.py` exit 0, zero-IP audit PASS; release 0.7.0 |

## Blockers
| # | Blocker | Impact | Who unblocks | Age |
| --- | --- | --- | --- | --- |
| — | None — D-001 owner approval received and recorded (2026-12-15) | None | — | — |

## Agent handoff checklist
1. Read `AGENTS.md`, `README.md`, this file, `docs/OWNER-REQUEST.md`, and `plan.md`.
2. Confirm approval status is `APPROVED (D-001, 2026-12-15)` and follow approved M1/M2 scope; scope changes require a new decision entry.
3. Confirm the task exists in `docs/TASKS.md` with scope, acceptance criteria, and a different verification agent.
4. Do not modify `/Users/joshtamayo/Documents/DodgeTrainer`.
5. Preserve `docs/OWNER-REQUEST.md` untouched.
6. On completion: write evidence, update task status, update this file, then hand to the verification agent.

## Releases
| Version | Date | Scope | Verified by | Notes |
| --- | --- | --- | --- | --- |
| 0.1.0 | 2026-12-15 | M1/M2 playtest build — grounded arena, Vaelor Q/W/E/R, dummies, drills, League-style controls, 33 tests | GPT-6.3 Astra (PASS) | Live at https://joshuajt13.github.io/RiftDodge/ |
| 0.2.0 | 2026-12-16 | D-005 — Q Tide Bolt instant linear skillshot, R Deep X Execute 1-shot, Riptide Echo rename, 34 tests | GPT-6.3 Astra (PASS) | Live at https://joshuajt13.github.io/RiftDodge/ |
| 0.3.0 | 2026-12-16 | D-006 — Zero Cooldowns toggle (HUD + Settings, persisted), Q cooldown 0.75s auto-attack cadence, 36 tests | GPT-6.3 Astra (PASS, 36/36 Vitest) | Live at https://joshuajt13.github.io/RiftDodge/ |
| 0.4.0 | 2026-12-16 | D-007 — Full drowned bay-harbor & spectral sea-green ocean visual/character overhaul (100% original, zero-IP), sea-harbor palette, 36 tests | GPT-6.3 Astra (PASS, 36/36 Vitest, zero-IP audit PASS) | Live at https://joshuajt13.github.io/RiftDodge/ |
| 0.5.0 | 2026-12-19 | D-008 — Tier 1 boots speed recalibration (`TIER1_BOOTS_SPEED = 220` world px/s), Q cooldown 0.18s, Q insta-kill on hit (keeps first-hit stop + 1.0s W/E/R refund), 36 tests | GPT-6.3 Astra (PASS, 36/36 Vitest) | Deployed to https://joshuajt13.github.io/RiftDodge/ |
| 0.6.0 | 2026-12-19 | D-009 — Compact HUD, single-screen no-scroll Main Menu (`ENTER HARBOR` visible), enemy aggro chase + contact pressure in active combat modes, fiery flame-pillar `aoe_ring`, bigger/slower blazing fireball `bolt` (100% original per D-002), 40 tests | GPT-6.3 Astra (PASS, 40/40 Vitest) | Deployed to https://joshuajt13.github.io/RiftDodge/ |
| 0.7.0 | 2026-12-20 | D-010 — Far minion spawns (never near player), minion HP bars removed, fog-of-war ambushers: Ironclad Dredger (`dredger`, brass `grab_arm`) & Mist Stalker (`stalker`, `spear`), 100% original per D-002, 46 tests | GPT-6.3 Astra (PASS, 46/46 Vitest, zero-IP audit PASS) | Deployed to https://joshuajt13.github.io/RiftDodge/ |

## Decision and scope record
- Decisions on record: D-001 Approved (2026-12-15; full M1/M2 build + GitHub Pages deploy per owner directive), D-002 Accepted (100% original visuals / zero-IP policy; Pyke mechanical inspiration only), D-003 Accepted (2026-12-15, under D-001; forked Vite + React + TypeScript + decoupled Canvas stack), D-004 Accepted (2026-12-15, under D-001; Tier-1-boots ~355 MS + grounded walking + low-key click indicator + Q/W/E/R kit contract; Q superseded by D-005), D-005 Approved (2026-12-16; Q Tide Bolt instant linear skillshot projectile + R Deep X Execute 1-shots any alive dummy in X hitbox regardless of HP), D-006 Approved (2026-12-16; Zero Cooldowns toggle on HUD/Settings + Q cooldown 0.75s auto-attack cadence; Completed & Verified), D-007 Approved (2026-12-16; full drowned bay-harbor & spectral sea-green visual/character overhaul, 100% original per D-002; Completed & Verified — GPT-6.3 Astra PASS, 36/36 Vitest, release 0.4.0), D-008 Approved (2026-12-19; Tier 1 boots speed recalibration to 220 world px/s + Q near-instant 0.18s cooldown and insta-kill on hit; Completed & Verified — GPT-6.3 Astra PASS, 36/36 Vitest, release 0.5.0), **D-009 Approved (2026-12-19; compact HUD, single-screen no-scroll Main Menu with `ENTER HARBOR` visible, enemy aggro chase + contact pressure in active combat modes, highly visible fiery flame-pillar `aoe_ring`, bigger/slower blazing fireball `bolt` — 100% original procedural art per D-002; Completed & Verified — GPT-6.3 Astra PASS, 40/40 Vitest, release 0.6.0)**, **D-010 Approved (2026-12-20; far minion spawns, removal of minion HP bars, and two fog-of-war ambushers — Ironclad Dredger (`dredger`, `grab_arm`) & Mist Stalker (`stalker`, `spear`) — 100% original per D-002; Completed & Verified — GPT-6.3 Astra PASS, 46/46 Vitest, release 0.7.0)**.
- Approved scope changes: 2026-12-20 — owner directed minions never spawn near the player, removal of minion health bars, and two original fog-of-war ambushers — Ironclad Dredger (walks in from outside view, throws a mechanical brass grappling arm to dodge) and Mist Stalker (walks in from fog of war, throws a coastal hunting spear to dodge), verbatim: "the minions should never spawn near me. get rid of their health bars as well. also add a blitzcrank type character that walk in from out of a view then throws a grabbing arm that i need to dodge. do the samething with nidalee that walks out from fog of war and then throws a spear that i have to dodge." (D-010 Approved, Completed & Verified — release 0.7.0; all names/visuals/audio 100% original per D-002 — Blitzcrank/Nidalee are mechanical inspiration only). 2026-12-19 — owner directed compact HUD, single-screen zero-scroll Main Menu (`ENTER HARBOR` visible without scrolling), active enemy aggro chase with contact pressure in combat modes, more visible fiery flame-pillar `aoe_ring`, and bigger/slower blazing fireball `bolt` (D-009 Approved, Completed & Verified; all new visuals 100% original per D-002). 2026-12-19 — owner directed initial movespeed closer to League Tier 1 boots and near-instant, insta-kill Q, verbatim: "initial movespeed is way too fast. it should be closer to tier 1 boots in league. the Q auto attack CD should be near instant and insta kill as well" (D-008 Approved, Completed & Verified; `TIER1_BOOTS_SPEED = 220`, `Q_MAX_COOLDOWN = 0.18`s, Q insta-kills any alive dummy on hit). 2026-12-16 — owner directed a full drowned bay-harbor / spectral sea-green visual & character overhaul (D-007 Approved, in progress), verbatim: "can we update the character and game to be fullly pyke themed. similar greens, bay harbor, sea themed, ocean stuff like that" — delivered 100% original per D-002. 2026-12-15 — owner approved the RiftDodge plan and full build, authorized pushing, and requested GitHub Pages upload for playtest. 2026-12-16 — owner directed Q become an Ezreal-Q-style projectile and R 1-shot enemies, verbatim: "make it so that Q is a projectile like ezreal Q and R 1 shots as well" (D-005 Approved). 2026-12-16 — owner directed a zero-cooldown abilities toggle and auto-attack-like Q cooldown, verbatim: "put a toggle on for zero cooldowns on abilities and make the Q cooldown the same as like an auto attack cool down." (D-006 Approved, Completed & Verified).
- Deferred: M3 champions/replay, accounts/backend/multiplayer.
- Safeguards: no subdelegation, no external sends, no billing changes, no paid overages, no bypassing safeguards, no credential exposure; `docs/OWNER-REQUEST.md` preserved untouched going forward.

## Next action
- **Gemini 4 Neon (manager):** D-010 shipped (release 0.7.0). Coordinate any follow-up owner feedback; M3 backlog: additional original champions, replay, polish.
- **Owner:** playtest the deployed D-010 (0.7.0) build at https://joshuajt13.github.io/RiftDodge/ and report feedback.
- **Any agent:** any further scope change requires a new `docs/DECISIONS.md` entry; refresh `plan.md` and run `python3 scripts/check-plan.py` before future handoffs/resets.
