# Decision Log — RiftDodge

One entry per decision. Short, dated, and reversible where possible. Owner approvals of scope are decisions and belong here.

## Index
| ID | Title | Date | Status |
| --- | --- | --- | --- |
| D-001 | Owner approval gate for M0 plan & M1 scope | 2026-12-15 | Approved (2026-12-15) — full build + GitHub Pages deploy |
| D-002 | 100% original visuals & zero-IP policy | 2026-12-15 | Accepted (owner-stated constraint) |
| D-003 | Forked Vite + React + TypeScript + Canvas architecture | 2026-12-15 | Accepted (2026-12-15, under D-001) |
| D-004 | Tier-1-boots ~355 MS + grounded walking + low-key click indicator + Q/W/E/R kit contract | 2026-12-15 | Accepted (2026-12-15, under D-001); Q superseded by D-005 |
| D-005 | Q instant linear skillshot bolt (Ezreal-Q style) & R 1-shot execute | 2026-12-16 | Approved (2026-12-16) — owner directive |
| D-006 | Zero Cooldowns toggle & auto-attack Q cooldown (0.75s) | 2026-12-16 | Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest), release 0.3.0 |
| D-007 | Full drowned bay-harbor & spectral sea-green visual/character overhaul (100% original) | 2026-12-16 | Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest), release 0.4.0 |
| D-008 | Tier 1 boots speed recalibration (220 MS) & Q near-instant (0.18s) insta-kill bolt | 2026-12-19 | Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest), release 0.5.0 |
| D-009 | Compact HUD, single-screen no-scroll menu, enemy aggro chase, and fireball/flame-pillar VFX | 2026-12-19 | Completed & Verified (GPT-6.3 Astra PASS, 40/40 Vitest), release 0.6.0 |
| D-010 | Far minion spawns, no minion HP bars, and fog-of-war ambushers (Ironclad Dredger & Mist Stalker) | 2026-12-20 | Completed & Verified (GPT-6.3 Astra PASS, 46/46 Vitest), release 0.7.0 |
| D-011 | Closer on-screen ambushers, slower spear, no tracking lines, obvious facing cues & +points kill popup | 2026-12-20 | Completed & Verified (GPT-6.3 Astra PASS, 48/48 Vitest), release 0.8.0 |
| D-012 | Confined pirate-harbor mid-lane (1600×820), pirate captain Vaelor with fishing hook & multi-layered deep-sea R execute SFX | 2026-12-20 | Completed & Verified (GPT-6.3 Astra PASS, 48/48 Vitest), release 0.8.0 |
| D-013 | Integrate `qiyana-combo-trainer` as-is into RiftDodge (release 0.9.0) | 2026-12-27 | Completed & Verified (Ticket Reviewer APPROVED, 88/88 Vitest), release 0.9.0 |
| D-014 | Authentic 1:1 Summoner's Rift Mid Lane (22 zones), painterly SR visuals, grounded 2.5D models, 1080p camera + interactive minimap & `Shift + QWER` Quick Cast with Indicator | 2026-12-27 | Approved (2026-12-27) — implemented, pending Ticket Reviewer verification (release 0.10.0) |

## Entry format
Each new decision uses this structure (no angle-bracket placeholders):
- Heading: `### D-NNN — short title`
- `Date:` YYYY-MM-DD
- `Status:` one of Pending, Proposed, Accepted, Rejected, or Superseded by D-NNN
- `Decider:` Owner or Gemini 4 Neon
- `Context:` what forced a choice
- `Decision:` what was chosen
- `Alternatives:` what else was considered and why rejected
- `Consequences:` trade-offs, follow-up work, task IDs
- `Evidence:` link or path

## D-001 — Owner approval gate for M0 plan & M1 scope
- Date: 2026-12-15
- Status: **Approved (2026-12-15)**
- Decider: owner
- Context: Engineering OS v1.0 required an explicit owner decision before any application implementation. DodgeTrainer was forked to RiftDodge and the owner asked for a grounded League-style walking champion inspired by Pyke's Q hook / W movespeed / E dash / R execute, with Tier 1 boots-like movespeed. The 7-point plain-language RiftDodge plan was presented to the owner for review.
- Decision: **Approved.** The owner explicitly approved the RiftDodge plan, authorized the full build, and requested a GitHub Pages upload for playtesting, verbatim: > "yes push it, and the yes the plan is approved and can be built and please upload to github pages for my playtest"
- Approved scope: full M1/M2 playtest build — grounded lane/rift arena, Tier-1-boots walking champion (Vaelor — Abyssal Harpooner) with full Q/W/E/R kit, enemy dummies with execute-threshold HP bars, training modes/drills per the approved plan, retained League-style mouse/stop controls, pure-TS decoupled engine, and headless verification — plus GitHub Pages deployment for owner playtest. Scope also authorizes git commit/push and GitHub Pages deploy per the owner's "yes push it" directive. M3 follows per `docs/ROADMAP.md`.
- Alternatives: Inferring approval from the fork request or from DodgeTrainer's approved status (rejected — explicit plan approval is required and never inferred across projects). Starting implementation before approval (rejected — violates the plan-first gate).
- Consequences: The D-001 gate is cleared; M1/M2 implementation and GitHub Pages deployment are unblocked. D-003 and D-004 are accepted under this approval. Scope changes still require a new decision entry.
- Evidence: Owner directive verbatim above (2026-12-15); `docs/OWNER-REQUEST.md`; `docs/HANDOFF.md` owner approval gate; `plan.md`.

## D-002 — 100% original visuals & zero-IP policy
- Date: 2026-12-15
- Status: **Accepted (owner-stated constraint; 2026-12-15)**
- Decider: owner
- Context: The owner asked for a champion inspired by Pyke with a Q hook, W movespeed, E dash, and R execute, while global and project rules prohibit copying any original animations or any League of Legends IP. The fork inherits DodgeTrainer's zero-IP policy.
- Decision: Every visual, animation, effect, sprite, character/model, champion/ability name, audio cue, and UI element is 100% original and procedurally drawn/styled. Pyke is mechanical inspiration only: zero copied League of Legends, Pyke, Riot Games, or `loldodgegame` assets, animations, sounds, names, icons, fonts, or recognizable trade dress. The original champion is **Vaelor — Abyssal Harpooner**; ability names are original (`Tide Harpoon`, `Abyssal Surge`, `Phantom Undertow`, `Deep X Execute`).
- Alternatives: Reusing or closely mimicking reference assets/names (rejected — IP/legal risk and explicit owner prohibition). Asset-store pack dependency (rejected — licensing overhead; original procedural canvas art preferred).
- Consequences: All renderer art, champion design, animations, and SFX are authored in-house (procedural Canvas + synthesized Web Audio); independent reviews and automated checks must audit for accidental copying.
- Evidence: `docs/OWNER-REQUEST.md`; `docs/PRODUCT.md`; `AGENTS.md`.

## D-003 — Forked Vite + React + TypeScript + Canvas architecture
- Date: 2026-12-15
- Status: **Accepted (2026-12-15, under D-001)**
- Decider: owner (proposed by Gemini 4 Neon)
- Context: RiftDodge is forked from the existing DodgeTrainer codebase, which already uses TypeScript + Vite + React with a pure-TS deterministic simulation engine (`src/engine/`) and HTML5 2D Canvas rendering (`src/render/`). RiftDodge needs grounded presentation and an ability kit while staying headlessly testable.
- Decision: Keep and evolve the forked stack: TypeScript + Vite + React + HTML5 2D Canvas, with the pure-TS fixed-timestep simulation engine in `src/engine/` decoupled from rendering/input. Extend `src/engine/` with grounded champion state and Q/W/E/R state machines/dummy entities; evolve `src/render/` for grounded terrain, walking gait/shadows, and ability VFX; extend `src/input/` for ability inputs; extend `src/settings/` for movespeed tuning and new settings; extend `src/components/` for RiftDodge HUD/modes/settings. Keep `paseo.json` real scripts (`dev`, `test`, `typecheck`, `build`, `check-plan`).
- Alternatives: Rewriting from scratch or switching to a game engine framework (Phaser/Pixi) — rejected as unnecessary churn and heavier with less determinism/testability. Discarding the inherited engine — rejected because the forked pure-TS core already supports deterministic tests and League-style input.
- Consequences: Inherited baseline stays untouched until D-001 approval; M1 tasks explicitly own evolving each module with tests; `tsc --noEmit`, Vitest, and Vite build remain verification gates.
- Evidence: `docs/ARCHITECTURE.md`; `docs/TESTING.md`; `paseo.json`; `package.json`.

## D-004 — Tier-1-boots ~355 MS + grounded walking + low-key click indicator + Q/W/E/R kit contract
- Date: 2026-12-15
- Status: **Accepted (2026-12-15, under D-001)**
- Decider: owner (proposed by Gemini 4 Neon)
- Context: The owner requested a game closer to League of Legends where the character walks on the ground, a Pyke-inspired champion with Q hook, W movespeed, E dash, and R execute, and movespeed similar to Tier 1 boots. DodgeTrainer's League-style mouse/stop contract must be retained.
- Decision: Adopt the following M1 contract:
  - **Grounded walking:** top-down 2.5D-styled lane/rift ground arena (stone/grass/river-edge grounding, cast foot shadows, walking gait animation) with a low-key original ground click indicator for right-click move destinations.
  - **Base movespeed:** Tier 1 boots feel, ~355 MS equivalent baseline, tunable in settings/practice.
  - **Champion:** Vaelor — Abyssal Harpooner (100% original, D-002).
  - **Q — Tide Harpoon:** tap/charge hook; hold to charge range while slowed with a crisp range indicator; release fires a piercing hook that pulls the first enemy champion/dummy hit toward the caster; quick tap fires a short-range forward skewer.
  - **W — Abyssal Surge:** decaying movement speed burst (+40% MS) with submerged mist/ripple aura and original camouflage ring indicator.
  - **E — Phantom Undertow:** directional dash leaving a spectral echo behind that rushes back to your current position after ~0.85s, stunning enemies in its path (line sweep).
  - **R — Deep X Execute:** crisp X-shaped ground telegraph at cursor; after ~0.4s delay it detonates — enemies below the execute HP threshold are executed, caster blinks to the X center, and a recast reset window opens.
  - **Retained controls/settings:** right-click (and hold/drag) move, `S` immediate Stop, Cursor Scale, Mouse Speed/Sensitivity with Pointer Lock + fallback, Camera Move Speed, rebindable hotkeys (defaults Q/W/E/R/S), hitbox overlay, `localStorage` persistence.
  - **Training modes:** Hook & Combo Arena, Hook Precision Drill, E-Flash/Dash-Stun & R-Execute Reset Chain Drill, Free Practice Sandbox with cooldown reset toggle.
- Alternatives: Floating/abstract avatar retained from DodgeTrainer (rejected — owner explicitly asked for walking on the ground). Non-League WASD movement (rejected — owner asked to be closer to League and DodgeTrainer already has League-style click-to-move). Copying Pyke names/visuals (rejected — D-002). Hard-coding ability timings (rejected — starting values should be tunable in practice/settings).
- Consequences: Engine, renderer, input, settings, and UI tests must cover the full contract; specific constants (~355 MS, +40% W, ~0.85s echo, ~0.4s R delay, reset window) are starting values tunable in practice mode.
- Evidence: `docs/OWNER-REQUEST.md`; `docs/PRODUCT.md`; `docs/ARCHITECTURE.md`; `docs/TESTING.md`.

## D-005 — Q instant linear skillshot bolt (Ezreal-Q style) & R 1-shot execute
- Date: 2026-12-16
- Status: **Approved (2026-12-16)**
- Decider: owner
- Context: After playtesting the M1/M2 build, the owner asked for Q to behave like a projectile skillshot (Ezreal-Q style) and for R to one-shot enemies, replacing the D-004 hold-to-charge hook/pull Q and the HP-threshold-only R execute.
- Decision: Owner directive, verbatim: > "make it so that Q is a projectile like ezreal Q and R 1 shots as well"
  - **Q — Tide Bolt** (100% original name/visuals/audio per D-002; Ezreal-Q is mechanical inspiration only): instant-cast fast linear skillshot projectile. No hold-to-charge and no pull. Travels in a straight line and stops on the first enemy hit. On hit, refunds 1.0s of active cooldowns.
  - **R — Deep X Execute:** 1-shots any alive dummy inside the X hitbox regardless of HP, retaining the X-shaped ground telegraph/delay, blink-to-X-center, and recast reset window.
- Alternatives: Keeping the D-004 charged hook/pull Q (rejected — superseded by the owner's explicit directive). Keeping R as an HP-threshold execute only (rejected — owner asked for a guaranteed 1-shot inside the X). Copying Ezreal names/visuals (rejected — D-002 zero-IP policy; mechanical inspiration only).
- Consequences: D-004's Q description (Tide Harpoon tap/charge hook + pull) is superseded by D-005's Tide Bolt; D-004's W, E, movespeed, controls, settings, and R blink/recast structure remain in force. Engine types, simulation, renderer, input, drills, and headless tests must be updated to the new Q and R behavior; independent re-verification required before handoff. `Q` naming in `docs/OWNER-REQUEST.md` remains untouched as historical source input.
- Evidence: Owner directive verbatim above (2026-12-16); `docs/HANDOFF.md`; `plan.md`.

## D-006 — Zero Cooldowns toggle & auto-attack Q cooldown (0.75s)
- Date: 2026-12-16
- Status: **Approved (2026-12-16) — Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest), release 0.3.0**
- Decider: owner
- Context: After playtesting D-005, the owner asked for a no-cooldown practice toggle and for Q's cooldown to match an auto-attack cadence so Q can be fired steadily like an auto attack.
- Decision: Owner directive, verbatim: > "put a toggle on for zero cooldowns on abilities and make the Q cooldown the same as like an auto attack cool down."
  - **Q cooldown:** `Q_MAX_COOLDOWN = 0.75`s — a 1.33 casts/sec auto-attack cadence. Q hits still refund 1.0s off W/E/R cooldowns, while Q retains its steady auto-attack rhythm (no self-refund onto Q).
  - **Zero Cooldowns toggle:** a persistent `zeroCooldowns` setting (stored via `localStorage` like other settings) available both on the in-game HUD in all modes and in Settings. When enabled it removes cooldowns on Q/W/E/R/Blink and immediately clears any active cooldowns when toggled on.
- Alternatives: Only offering zero cooldowns in Free Practice Sandbox (rejected — owner asked for a toggle on abilities generally); making Q spammable with zero cooldown by default (rejected — owner asked for Q to match auto-attack cadence, with zero cooldowns remaining an opt-in toggle); leaving Q cooldown unchanged (rejected — explicit owner directive).
- Consequences: Engine cooldown constants/logic, settings persistence, HUD and Settings UI, and headless tests must support `Q_MAX_COOLDOWN = 0.75`s and the `zeroCooldowns` toggle across all modes; independent verification required before handoff. D-004/D-005 Q projectile behavior and 1.0s W/E/R refund on Q hit remain in force.
- Evidence: Owner directive verbatim above (2026-12-16); `docs/HANDOFF.md`; `plan.md`.

## D-007 — Full Drowned Bay-Harbor & Spectral Sea-Green Visual/Character Overhaul (100% Original)
- Date: 2026-12-16
- Status: **Approved (2026-12-16) — Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest), release 0.4.0**
- Decider: owner
- Context: After playtesting the M1/M2 build, the owner asked for the character and game to be fully re-themed around a deep-sea, drowned bay-harbor, spectral sea-green aesthetic (similar greens, bay harbor, sea/ocean themes), while the project's D-002 zero-IP policy forbids copying any League of Legends, Pyke, Riot Games, or Bilgewater assets, names, or trade dress.
- Decision: Owner directive, verbatim: > "can we update the character and game to be fullly pyke themed. similar greens, bay harbor, sea themed, ocean stuff like that"
  - Deliver a full **drowned bay-harbor & spectral sea-green aesthetic overhaul** across champion, arena, VFX, UI, and audio: spectral sea-green and harbor-brass palette, drowned harbor/wharf and tidal-ocean environment dressing, and sea-themed original presentation.
  - **Explicit D-002 compliance:** 100% original procedural art, original champion name **Vaelor — Abyssal Harpooner**, and original ability names (`Tide Bolt`, `Abyssal Surge`, `Phantom Undertow`, `Deep X Execute`). Zero copied or homage League of Legends / Pyke / Riot Games / Bilgewater assets, names, icons, fonts, animations, or audio. "Pyke themed" is interpreted strictly as the spectral sea-green / drowned-harbor mood, never as copied IP.
  - **Palette contract (`src/types/game.ts`):** `VAELOR_CHAMPION` colors updated to `primaryColor: #10b981`, `secondaryColor: #063b33`, `accentColor: #e8b954`, `executeColor: #f43f5e`; `GAME_MODES` accent colors updated to harmonious sea-harbor tones (`#2ef2b2`, `#e8b954`, `#f43f5e`, `#34d399`). All type definitions, constants, mode IDs, and keybinds remain unchanged.
- Alternatives: Copying Pyke/Bilgewater visual identity or names (rejected — violates D-002 zero-IP policy and legal/owner constraint). Partial recolor only (rejected — owner asked for the character and game to be fully themed, including harbor/sea environment dressing).
- Consequences: Renderer (champion, grounded harbor/tidal arena, VFX), UI/HUD palette, and any audio cues should move to the sea-green/harbor-brass D-007 palette; engine behavior, modes, keybinds, and existing tests must stay intact. Independent verification is required before handoff.
- Evidence: Owner directive verbatim above (2026-12-16); `docs/DECISIONS.md` D-002; `docs/HANDOFF.md`; `plan.md`.

## D-008 — Tier 1 boots speed recalibration (220 MS) & Q near-instant (0.18s) insta-kill bolt
- Date: 2026-12-19
- Status: **Completed & Verified (2026-12-19) — GPT-6.3 Astra PASS (36/36 Vitest, typecheck/build/check-plan exit 0), release 0.5.0**
- Decider: owner
- Context: After playtesting the D-007 (0.4.0) build, the owner reported that the champion's initial movespeed felt far too fast relative to League Tier 1 boots and asked for Q to fire near-instantly and instantly kill on hit.
- Decision: Owner directive, verbatim: > "initial movespeed is way too fast. it should be closer to tier 1 boots in league. the Q auto attack CD should be near instant and insta kill as well"
  - **Base movespeed:** `TIER1_BOOTS_SPEED = 220` world px/s, calibrated to League Tier 1 boots body-length pacing on the 30px-diameter canvas (replaces the ~355 MS baseline from D-004).
  - **Q cooldown:** `Q_MAX_COOLDOWN = 0.18`s — near-instant auto-attack cadence (replaces the 0.75s cooldown from D-006); unaffected by the Zero Cooldowns toggle behavior otherwise.
  - **Q insta-kill:** Q Tide Bolt insta-kills any alive dummy on hit, while keeping nearest/first-hit stopping and the 1.0s W/E/R cooldown refund on hit.
- Alternatives: Further incremental tuning of ~355 MS (rejected — owner said initial movespeed is way too fast; 220 px/s calibrates to Tier 1 boots pacing on the 30px-diameter canvas). Keep 0.75s Q cooldown (rejected — owner asked for near-instant). HP-threshold Q damage (rejected — owner asked for insta-kill).
- Consequences: Engine movespeed constant, Q cooldown constant, Q hit handling, settings/practice tuning defaults, and headless tests must be updated to 220 px/s, 0.18s, and insta-kill-on-hit; independent verification required before handoff. D-002 zero-IP visuals/names, D-005 Q projectile behavior, and D-006 Zero Cooldowns toggle remain in force. `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner directive verbatim above (2026-12-19); `docs/HANDOFF.md`; `plan.md`.

## D-009 — Compact HUD, single-screen no-scroll menu, enemy aggro chase, and fireball/flame-pillar VFX
- Date: 2026-12-19
- Status: **Completed & Verified (2026-12-19) — GPT-6.3 Astra PASS (40/40 Vitest, typecheck/build/check-plan exit 0), release 0.6.0**
- Decider: owner
- Context: After the D-008 (0.5.0) build, the owner reported gameplay and presentation friction: the in-game HUD is too large and obstructs gameplay, the Main Menu requires scrolling on the deploy viewport, enemies are passive rather than actively chasing once they detect the player, yellow `aoe_ring` ground telegraphs are too low-contrast, and pink `bolt` projectiles are too small/fast and read as plain balls instead of blazing fireballs.
- Decision: Owner directive, verbatim: > "Make the in-game HUD much smaller/compact so it doesn't obstruct gameplay. Make the Main Menu fit entirely on one screen with zero scrolling (no scrollbar, ENTER HARBOR visible without scrolling). Once enemies detect the player on screen, they actively chase the player (with contact pressure in active combat modes) so the player must defend themselves. Make yellow ground AoE rings (aoe_ring) much more visible and fiery like flame pillars (100% original procedural art per D-002). Make pink projectile balls (bolt) bigger, slower, and rendered as blazing fireballs (100% original procedural art per D-002)."
  - **Compact HUD:** shrink in-game HUD footprint (ability slots, bars, indicators) so it does not obstruct gameplay while retaining all controls, cooldown reads, and mode info.
  - **Single-screen Main Menu:** menu fits entirely within one viewport with zero page scrolling and no visible scrollbar; `ENTER HARBOR` call-to-action visible without scrolling.
  - **Enemy aggro chase:** once enemies detect the player on screen, they actively chase the player; active combat modes add contact pressure so the player must defend themselves.
  - **Visible fiery `aoe_ring`:** yellow ground AoE rings become much more visible and fiery, styled like flame pillars via 100% original procedural canvas art.
  - **Bigger, slower, blazing fireball `bolt`:** pink projectile balls are increased in size, reduced in speed, and rendered as blazing fireballs via 100% original procedural art.
  - **Explicit D-002 compliance:** every new VFX (flame pillar, fireball) is 100% original procedural canvas art — zero copied League of Legends, Pyke, Riot Games, or other IP assets, names, icons, fonts, or audio.
- Alternatives: Cosmetic-only HUD scaling with full-size panels (rejected — still obstructs gameplay); menu scroll hidden via `overflow: hidden` without fitting content (rejected — `ENTER HARBOR` would be clipped/unreachable); cosmetic-only fire tint without size/speed changes (rejected — owner asked for bigger, slower, blazing fireballs).
- Consequences: UI/HUD components and menu layout, enemy AI/detection/chase + contact-pressure simulation in `src/engine/`, renderer `aoe_ring`/`bolt` VFX, and headless tests must be updated; independent review required before handoff. D-002 zero-IP policy, D-005 Q/R behavior, D-006 Zero Cooldowns toggle, and D-008 220 MS + 0.18s Q insta-kill remain in force. `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner directive verbatim above (2026-12-19); `docs/DECISIONS.md` D-002; `docs/HANDOFF.md`; `plan.md`.

## D-010 — Far minion spawns, no minion HP bars, and fog-of-war ambushers (Ironclad Dredger & Mist Stalker)
- Date: 2026-12-20
- Status: **Completed & Verified (2026-12-20) — GPT-6.3 Astra PASS (46/46 Vitest, typecheck/build/check-plan exit 0, zero-IP audit PASS), release 0.7.0**
- Decider: owner
- Context: After the D-009 (0.6.0) build, the owner reported that minions spawn too close to the player, that minion health bars clutter the playfield, and requested two new ambusher enemy archetypes that walk in from outside the view / fog of war and throw dodgeable skillshots.
- Decision: Owner directive, verbatim: > "the minions should never spawn near me. get rid of their health bars as well. also add a blitzcrank type character that walk in from out of a view then throws a grabbing arm that i need to dodge. do the samething with nidalee that walks out from fog of war and then throws a spear that i have to dodge."
  - **Far minion spawns:** minions must never spawn near the player; spawn positions are placed at a safe distance outside the player's vicinity (and outside the view where appropriate).
  - **Remove minion HP bars:** minion health bars are no longer rendered.
  - **Ironclad Dredger (`dredger`):** original ambusher that walks in from outside the view and throws a mechanical brass grappling arm (`grab_arm`) the player must dodge.
  - **Mist Stalker (`stalker`):** original ambusher that walks in from fog of war and throws a coastal hunting spear (`spear`) the player must dodge.
  - **Explicit D-002 compliance:** all names, visuals, animations, and audio for the Ironclad Dredger and Mist Stalker (and their `grab_arm` / `spear` projectiles) are 100% original procedural art. Blitzcrank and Nidalee are mechanical inspiration only — zero copied League of Legends, Riot Games, Blitzcrank, Nidalee, or other IP assets, names, icons, fonts, animations, or audio.
- Alternatives: Copying Blitzcrank/Nidalee names or visuals (rejected — violates D-002 zero-IP policy). Cosmetic-only HP bar hiding without fixing minion spawn distances (rejected — owner asked for both). Instant spawn-in-place ambushers (rejected — owner explicitly asked for them to walk in from out of view / fog of war).
- Consequences: Engine spawn logic, enemy archetypes/AI/projectiles (`grab_arm`, `spear`), renderer (minion HP bar removal, original Dredger/Stalker art and projectiles, fog-of-war entry), and headless tests must be updated; independent review required before handoff. D-002 zero-IP policy and prior decisions (D-004–D-009) remain in force. `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner directive verbatim above (2026-12-20); `docs/DECISIONS.md` D-002; `docs/HANDOFF.md`; `plan.md`.

## D-011 — Closer on-screen ambushers, slower spear, no tracking lines, obvious facing cues & +points kill popup
- Date: 2026-12-20
- Status: **Completed & Verified (2026-12-20) — GPT-6.3 Astra PASS (48/48 Vitest, typecheck/build/check-plan exit 0, zero-IP audit PASS), release 0.8.0**
- Decider: owner
- Context: After the D-010 (0.7.0) build, the owner reported that both ambushers (`Ironclad Dredger` & `Mist Stalker`) shoot from too far off-screen, that `Mist Stalker`'s spear is too fast to react to, that their dashed aim/tracking lines are unhelpful/visual clutter, and that the `'1-SHOT!'` floating callout on minion kills should instead show the points gained.
- Decision: Owner directive, verbatim: > "Move both ambushers (Ironclad Dredger & Mist Stalker) closer on-screen before shooting (stopPos ~240–300px from player, spawn ~520–600px). Slow Mist Stalker's spear projectile (~41% slower: base 390). Remove both ambushers' dashed aim/tracking lines and make their facing direction very obvious via silhouette, weapon orientation, and short forward foot chevron. Remove the '1-SHOT!' floating callout on minion kills and replace it with +{points} gained (e.g. '+220')."
  - **Closer ambushers:** both ambushers move closer on-screen before shooting — `stopPos` ~240–300px from the player, spawn ~520–600px away.
  - **Slower Mist Stalker spear:** spear projectile base speed reduced ~41% to `390`.
  - **No tracking lines, obvious facing:** remove both ambushers' dashed aim/tracking lines; make facing direction very obvious via silhouette, weapon orientation, and a short forward foot chevron.
  - **`+{points}` kill popup:** remove the `'1-SHOT!'` floating callout on minion kills and replace it with the points gained, e.g. `'+220'`.
  - **Explicit D-002 compliance:** all ambusher visuals, facing cues, weapon orientation, and chevron markers remain 100% original procedural art — zero copied League of Legends, Riot Games, Blitzcrank, Nidalee, or other IP assets, names, icons, fonts, animations, or audio.
- Alternatives: Moving ambushers closer without adjusting spawn distance (rejected — spawn would appear on-screen/too close). Removing tracking lines without adding clear facing cues (rejected — player needs readable facing/aim direction). Keeping the `'1-SHOT!'` callout (rejected — owner asked for `+{points}` feedback).
- Consequences: Engine ambusher positioning (`stopPos`, spawn range) and spear base speed, renderer ambusher facing cues (silhouette, weapon orientation, forward foot chevron) with dashed tracking lines removed, kill-popup text (`+{points}` replacing `'1-SHOT!'`), and headless tests must be updated; independent review required before handoff. D-002 zero-IP policy and prior decisions (D-004–D-010) remain in force. `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner directive verbatim above (2026-12-20); `docs/DECISIONS.md` D-002; `docs/HANDOFF.md`; `plan.md`.

## D-012 — Confined pirate-harbor mid-lane (1600×820), pirate captain Vaelor with fishing hook & multi-layered deep-sea R execute SFX
- Date: 2026-12-20
- Status: **Completed & Verified (2026-12-20) — GPT-6.3 Astra PASS (48/48 Vitest, typecheck/build/check-plan exit 0, zero-IP audit PASS), release 0.8.0**
- Decider: owner
- Context: After the D-010 (0.7.0) build, the owner asked for a tighter map focused on a single mid lane styled like a pirate-harbor/Swimmer's-Rift-flavored arena, a more pirate-like main character wielding a fishing hook, and a dramatic multi-layered deep-sea execution sound effect for R.
- Decision: Owner directive, verbatim: > "also lets confine the map to just a midlane and redesign it to look more similarly to summoners rift but bilgewater themed. make the main character look more like a pirate with a fishing hook. also lets add a sick execution sound effect similar to pyke ult for the R"
  - **Confined pirate-harbor mid-lane arena (1600×820):** restrict the playable arena to a single mid lane, redesigned to evoke a naval-harbor lane (harbor walls, wharf/plank border, sea-green river/water edges) via 100% original procedural art. All ambusher/minion spawn and movement bounds respect the confined arena.
  - **Pirate captain Vaelor with fishing hook:** rework the champion render to read as an original pirate captain — tricorn/bicorne hat, coat, and a held fishing hook/gaff — with matching original animations/shadows while keeping the grounded walking presentation and Q/W/E/R kit unchanged.
  - **Multi-layered deep-sea R execute SFX:** add a dramatic synthesized Web Audio execution cue for `Deep X Execute` — e.g. low sub-bass drop, wet spectral whoosh, metallic hook-blade shimmer, and a resonant tail — 100% original synthesis.
  - **Explicit D-002 compliance:** all visuals, animations, names, and audio remain 100% original procedural Canvas art and synthesized Web Audio. Summoner's Rift, Bilgewater, and Pyke are mechanical/mood inspiration only — zero copied League of Legends / Riot Games assets, names, icons, fonts, animations, or audio.
- Alternatives: Copying Summoner's Rift/Bilgewater/Pyke art or sound files (rejected — violates D-002 zero-IP policy). Keeping the full-size arena and merely recoloring (rejected — owner asked to confine the map to a single mid lane). Cosmetic-only sound tweak (rejected — owner asked for a dramatic multi-layered execution effect).
- Consequences: Arena dimensions/bounds (`1600×820` mid-lane), spawn/bounds logic, terrain rendering, champion art/animation, R execute audio synthesis, and headless tests must be updated; independent review required before handoff. D-002 zero-IP policy and prior decisions (D-004–D-011) remain in force. `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner directive verbatim above (2026-12-20); `docs/DECISIONS.md` D-002; `docs/HANDOFF.md`; `plan.md`.

## D-013 — Integrate `qiyana-combo-trainer` as-is into RiftDodge (release 0.9.0)
- Date: 2026-12-27
- Status: **Completed & Verified (2026-12-27) — Ticket Reviewer APPROVED (typecheck exit 0, 88/88 Vitest, build exit 0, `check-plan.py` exit 0), release 0.9.0**
- Decider: owner
- Context: The owner directed integrating the existing original `qiyana-combo-trainer` into RiftDodge as a playable trainer within the same deployed app, then commit and push it for GitHub Pages playtest.
- Decision: Owner approval (2026-12-27) to integrate `qiyana-combo-trainer` into RiftDodge as-is and push to `origin/main` for GitHub Pages playtest.
  - **As-is integration:** import the trainer under `src/qiyana/` (sim, render, input, audio, UI) and expose it through `src/components/QiyanaTrainerView.tsx`, mounted via the `#qiyana` hash route and a Main Menu launcher button, with a `Back to RiftDodge` return button.
  - **Scoped D-002 exception:** the `Qiyana` name (and the imported trainer's existing content) is permitted for this trainer as a documented scoped exception to the D-002 zero-IP policy; all other RiftDodge content remains 100% original.
  - **Release 0.9.0:** verified by Ticket Reviewer `APPROVED` (typecheck exit 0, 88/88 Vitest, build exit 0, `check-plan.py` exit 0); commit `D-013: Integrate Qiyana Combo Trainer (0.9.0)` and push to `origin/main`.
- Alternatives: Rebuilding/renaming the trainer from scratch (rejected — owner asked for it as-is). Treating the `Qiyana` name as a full D-002 repeal (rejected — exception is scoped to this trainer only).
- Consequences: `src/qiyana/`, `src/components/QiyanaTrainerView.tsx`, `src/App.tsx`, `src/components/MainMenu.tsx`, and tests (`tests/qiyana-sim.test.ts`, `tests/qiyana-integration.test.ts`) ship in RiftDodge 0.9.0. D-001–D-012 otherwise remain in force; `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner approval (2026-12-27) to commit and push the already-verified Qiyana Combo Trainer integration; Ticket Reviewer APPROVED; `docs/HANDOFF.md`; `plan.md`.

## D-014 — Authentic 1:1 Summoner's Rift Mid Lane, painterly visuals, 1080p camera + minimap & Shift+QWER Quick Cast with Indicator
- Date: 2026-12-27
- Status: **Approved (2026-12-27) — implementation complete, pending Ticket Reviewer verification (release 0.10.0)**
- Decider: owner
- Context: After D-013 (0.9.0), the imported Qiyana Combo Trainer still used a compressed ~45%-scale dark-esports mini-arena (`2400×1600 u`, `-30.96°` tilt, `1720 u` turret spacing). The owner directed upgrading it to an authentic 1:1 Summoner's Rift Mid Lane (Season 14 / 2024+ terrain) with exact Riot API dimensions, painterly Summoner's Rift visuals, grounded 2.5D Qiyana & dummy models, expressive Q projectiles & W terrain-siphon VFX, an authentic 1080p SR camera + interactive minimap, and `Shift + QWER` Quick Cast with Indicator.
- Decision: Owner directive (2026-12-27) — implement D-014 with the following scope:
  - **1:1 SR Mid Lane geometry (1 world unit = 1 League unit):** anchor local origin at `SR_MID_ORIGIN = (7400.5, 7453)` with `srToWorld`/`worldToSR`, exact 45° `(s, t)` lane basis, `5600×4800 u` playable bounds (`[-2800,2800] × [-2400,2400]`), and Blue/Red T1 turrets at exact SR `(5846,6396)`/`(8955,8510)` (`3759.64 u` apart, symmetric `(-1554.5,+1057)`/`(+1554.5,-1057)`). Complete **22 terrain zones** (12 rock walls + 2 turrets = 14 rock/impassable; 2 ice rivers; 6 grass bushes) plus 4 decorative `BRAZIER_ANCHORS`. Exact turret constants `TURRET_RADIUS = 88.4`, `TURRET_ATTACK_RANGE_EDGE = 750`, `TURRET_RING_RADIUS = 838.4`, `TURRET_AGGRO_CENTER_DIST = 903.4`. S14 mid-lane width `960 u` (`wall_ne` ↔ `wall_se`), S14 river-bush clearance `980 u` (`bush_nw` ↔ `bush_se`), `370 u` Raptor wall hop thickness.
  - **1:1 Qiyana mechanics audit fixes:** `QIYANA_BASE_MS = 335` + `BOOTS_MS_BONUS {none:0, tier1:25, tier2:45}` (`335 / 360 / 380` selectable `bootsTier`), empowered AA `+25 u` edge range (`305 u` center-to-center vs `280 u` base), `Q_BASE_RANGE = 525` and elemental Q phase-2 `340 u` (`525 + 340 = 865 u` total reach), `E_DASH_DISTANCE = 650`, `R_ROCK_PERIMETER_REACH = 1200`. W wall-hop succeeds flush across the 370 u-thick `wall_ne` and clamps lane-side from 200 u off-wall; `wSiphon` VFX state records `grabPoint` & `element` for `320 ms`.
  - **Painterly SR visuals (100% original procedural Canvas 2D per D-002/D-013):** 7-layer SR Mid Lane look — lush olive/emerald grass, dirt shoulders & turret plazas, cracked 45° cobblestone road with center medallion, stepped river banks & shimmering animated river water, purple wildflowers, 2.5D mossy extruded stone walls, 4 animated flame braziers, swaying S14 bushes with in-brush transparency, Blue/Red T1 turrets with exact `838.4 u` attack range rings; grounded 2.5D Qiyana & Target Dummy models, expressive Q projectiles & W terrain-siphon VFX; static ground pre-baked into a 2×2 offscreen tile cache for 60+ FPS.
  - **Authentic 1080p SR camera & interactive minimap:** `DEFAULT_VIEW_HEIGHT_U = 1350` locked vertical FOV (`2400×1350 u` visible world on 16:9 at `zoom = 1.0`), zoom clamped `[0.65, 1.40]` (`step 0.08`), Locked/Free modes, `Y` toggles camera lock, hold `Space` centers on Qiyana (retry stays `Tab`; legacy Space retry fallback removed), Free-cam edge-pan at `edgePanSpeed` (`1800 u/s` default, configurable `800–3200`), `160 u` arena overscroll clamp, auto-frame on drill load/reset (Drill 1 at `zoom = 0.88` centered `(0,0)`; Drills 2–10 & Sandbox at `zoom = 1.0`). Bottom-right `210×180 px` interactive minimap (`7:6` arena aspect) with static terrain bake, live moving champion/dummy/R overlays, white camera viewport box, minimap LMB pan / RMB walk intercept so clicks never leak to the arena.
  - **League input fidelity:** `Shift + Q/W/E/R` = Quick Cast with Indicator (keydown previews `onIndicatorChange('Q'|'W'|'E'|'R')` without casting; matching keyup casts even if Shift was already released; RMB or `Escape` cancels to `null` without casting). `Space` = hold-to-center camera (`onSpaceCameraChange`), `KeyY` = toggle camera lock (`onToggleCameraLock`), mouse-wheel zoom callback, pointer tracking for edge-pan.
  - **Drills & tests:** all 10 progressive drills remapped to 1:1 SR Mid Lane coordinates (Drill 1 Camera `zoom 0.88` at `(0,0)`; Drill 9 `flashDest = st(330,-520)`; Drill 10 `wCorner = st(820,-495)`); `tests/qiyana-sim.test.ts` migrated + D-014 assertions added; new `tests/qiyana-camera.test.ts`; `tests/qiyana-integration.test.ts` adds `Shift+QWER`, RMB/Esc cancel, `Space`/`KeyY`/`Tab` input tests.
  - **Policy:** `D-013`'s scoped naming exception for the Qiyana trainer remains in force; all artwork in `arenaRenderer.ts` / `minimapRenderer.ts` is 100% original procedural HTML5 Canvas 2D with zero external/copied Riot sprites, textures, or audio. Core RiftDodge files outside `src/qiyana/` and `tests/qiyana-*.test.ts` remain untouched.
- Alternatives: Keeping the compressed ~45%-scale mini-arena (rejected — owner asked for authentic 1:1 SR Mid Lane dimensions, camera and painterly visuals). Copying Riot sprites/textures/audio (rejected — violates D-002 zero-IP policy and D-013's procedural-only visual contract). Fitting the whole arena on screen or fixed zoom (rejected — owner asked for an authentic 1080p SR camera with interactive minimap). Leaving `Space` as instantaneous retry (rejected — conflicts with League hold-to-center camera; retry remains on `Tab`).
- Consequences: `src/qiyana/sim/{arena,qiyana,drills,engine,types}.ts`, `src/qiyana/render/{camera,minimapRenderer,arenaRenderer,renderer}.ts`, `src/qiyana/input/{keybinds,inputManager}.ts`, `src/qiyana/ui/*`, and `src/qiyana/mount.ts` change in release 0.10.0. Tests and docs updated; release 0.10.0 awaits Ticket Reviewer verification. D-001–D-013 otherwise remain in force; `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: Owner directive (2026-12-27); `docs/HANDOFF.md`; `plan.md`; `tests/qiyana-sim.test.ts`; `tests/qiyana-camera.test.ts`; `tests/qiyana-integration.test.ts`.

## D-015 — 25-Frame Davemon + Owner Qiyana Mid VOD Computer-Vision Calibration (release 0.11.0)
- Date: 2026-12-27
- Status: **Approved — implementation complete, pending Ticket Reviewer verification (release 0.11.0)**
- Decider: owner / manager (D-015 calibration spec)
- Context: Live 1280×720 trainer renders were compared against a computer-vision audit of 25 real 1280×720 Qiyana Mid gameplay frames from Davemon + owner VODs. The D-014 build still read as a flat tabletop mini-arena: uniform `1350 u` vertical ground span (rigid 45° lane), pitch-black checkerboard mid floor, clipped pillow bushes, tiny coastal-drop walls, small round campfire braziers, flat 94 px turret disks, an oversized Qiyana with no self HP bar, a green ally-style enemy dummy bar, missing RMB ground click chevrons, an opaque Grass Q box, and a minimap blanked to solid `#1c2420`.
- Decision: Calibrate the Qiyana Mid Trainer to the 25-frame VOD measurements (100% original procedural Canvas 2D per D-002/D-013; `src/qiyana/sim/` untouched — circular League world units and all 10 deterministic drill replays preserved):
  - **56° pitch camera foreshortening:** `CAMERA_PITCH_Y_SCALE = 0.83` (`sin(56°) ≈ 0.829`); keep `DEFAULT_VIEW_HEIGHT_U = 1350` and `scale = h / 1350`, add `scaleY = scale * 0.83`; `2400 × 1626.5 u` visible ground at zoom 1.0; exact isometric `worldToScreen` ↔ `canvasToWorld` round-trip; 45° mid-lane diagonal renders at `atan(0.83) ≈ 39.69°`; `scaleWorldX/Y` + `traceGroundCircle` helpers.
  - **Painterly muted Summoner's Rift ground & sparse broken stones:** desaturated olive grass meadow with NW→SE directional light wash; warm muted feathered earth lane bed; dark mortar grid and dark-rimmed bullseye removed; sparse distance-weighted weathered flagstones (~72% center, ~55% turret approaches, ~28% outer shoulders) with soft seams and a low-contrast sunken carved center relief; irregular chamfered mossy river-bank stones; cool blue-slate ambient wall/turret shadows; deeper reflective teal-slate river with sky-glint caustics and no dashed cartoon foam.
  - **Tall unclipped S14 bushes & 56 u lifted 2.5D cliff walls + pines:** bush roots stay inside `zone.polygon` while 36–60 u tall curved swaying grass stalks break freely above the top edge (no `ctx.clip()`, no hard outline; canopy alpha drops to 0.58 when Qiyana is inside). Wall bases anchor to the true `zone.polygon` footprint; cliff top caps lift `56 u` upward in `-Y` with craggy slate strata quads, beveled limestone rim, organic mossy plateau, and deterministic layered evergreen pine/shrub canopies that never bleed onto the playable lane.
  - **Chunky 2.5D brazier shrines & towering 285 u Blue/Red T1 turrets:** braziers become angled two-tier carved stone daises (~78×58 u base, 30 u `-Y` rise) with recessed fire bowls, dancing flames, sparks, and isometric warm light wash. Turrets extrude ~205 u stone spires on elliptical carved pedestals (total ~285 u vertical presence) with team energy seams, hanging banners, gold/bronze collars, elliptical `838.4 u` attack range rings, culling margin for tall spires, and turret HP bars.
  - **Characters & League bars:** compact 3/4 standing Qiyana (~1.30r tall) centered inside her giant luminous Ohmlatl ring (~1.88r, tilted ~0.86 ellipse) with elemental rim energy; 3/4 Practice Tool Target Dummy (burlap/wood/iron post, cross-arms, red bullseye crest, helm, hit flash + recoil); always-crimson Enemy HP bar plus Qiyana's League self HP/Mana/Level bar, standardized 108 px bar geometry, exact 100-HP / 1000-HP black ticks, 50% Rock execute notch, CC bar, and 220 ms smooth delayed damage drain bar.
  - **Feedback & VFX polish:** 4 converging bright green RMB ground-click chevrons (red on Attack Move); translucent shimmering serrated chartreuse-emerald Grass Q stealth canopy (no opaque box or center pill); additive (`globalCompositeOperation = 'lighter'`) white-hot cores/blooms for Q/W/R, multi-faceted Ice Q root shards, curved golden-white R crescent shockwave, removed active-E dashed future-path line; League-typed floating damage numbers (orange-red physical, big fiery gold-orange + burst on <50% Rock execute, blue-violet elemental, white true); guided waypoint dummy-overlap fix; duplicate W siphon beam removed.
  - **Blank-minimap fix:** the `#1c2420` backing plate is drawn before map content in `render()`; no opaque `#1c2420` fill occurs after the white viewport box stroke. Minimap palette calibrated to League values.
  - **Regression tests:** `tests/qiyana-camera.test.ts` updated for `1626.506 u` vertical span / `813.253 u` half-height plus new tests for `scaleY`, 56° `worldToScreen` ↔ `canvasToWorld` round-trip, 39.69° lane diagonal, and a mock-context minimap non-overwrite guard.
- Alternatives: Keeping the flat 45° tabletop presentation (rejected — 25-frame VOD audit measured 56° foreshortening, ~39.7° lane diagonal, and much taller silhouettes). Copying Riot textures/sprites/audio (rejected — violates D-002/D-013 zero-IP procedural-art contract). Modifying `src/qiyana/sim/` geometry (rejected — world units/deterministic replays preserved).
- Consequences: `src/qiyana/render/{camera,arenaRenderer,vfxRenderer,minimapRenderer}.ts`, `tests/qiyana-camera.test.ts`, and docs change in release 0.11.0; `src/qiyana/sim/` stays untouched; all artwork remains 100% original procedural Canvas 2D. D-001–D-014 otherwise remain in force; `docs/OWNER-REQUEST.md` stays untouched.
- Evidence: D-015 spec (`d015-spec.md`), 25-frame VOD manifest + computer-vision measurements; `docs/HANDOFF.md`; `plan.md`; `tests/qiyana-camera.test.ts`.

## Open decisions
| ID | Question | Needed by | Owner |
| --- | --- | --- | --- |
| D-001 | Does the owner approve the RiftDodge M0 plan and M1 scope? | Resolved 2026-12-15 — **Approved** (full build + GitHub Pages) | Owner |
| D-004 tuning | Confirm starting constants (W +40% decay, E ~0.85s, R ~0.4s, R reset window, ~355 MS baseline) | Approved under D-001 as tunable starting values | Owner |
| D-005 | Q projectile (Ezreal-Q style) & R 1-shot execute | Resolved — **Approved** (2026-12-16); implemented & verified (GPT-6.3 Astra PASS, 34/34 Vitest) | Owner |
| D-006 | Zero Cooldowns toggle & auto-attack Q cooldown (0.75s) | Resolved — **Approved**; Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest, release 0.3.0) |
| D-007 | Full drowned bay-harbor & spectral sea-green visual/character overhaul (100% original) | Resolved — **Approved (2026-12-16)**; Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest, release 0.4.0) | Owner |
| D-008 | Tier 1 boots speed recalibration (220 MS) & Q near-instant (0.18s) insta-kill bolt | Resolved — **Approved (2026-12-19)**; Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest, release 0.5.0) | Owner |
| D-009 | Compact HUD, single-screen no-scroll menu, enemy aggro chase, fiery `aoe_ring` flame pillars & blazing fireball `bolt` (100% original per D-002) | Resolved — **Approved (2026-12-19)**; Completed & Verified (GPT-6.3 Astra PASS, 40/40 Vitest, release 0.6.0) | Owner |
| D-010 | Far minion spawns, no minion HP bars, fog-of-war ambushers Ironclad Dredger (`grab_arm`) & Mist Stalker (`spear`) (100% original per D-002) | Resolved — **Approved (2026-12-20)**; Completed & Verified (GPT-6.3 Astra PASS, 46/46 Vitest, release 0.7.0) | Owner |
| D-011 | Closer on-screen ambushers (`stopPos` ~240–300px, spawn ~520–600px), slower Mist Stalker spear (base `390`), no dashed tracking lines + obvious facing cues (silhouette, weapon orientation, forward foot chevron), `+{points}` kill popup replacing `'1-SHOT!'` (100% original per D-002) | Resolved — **Approved (2026-12-20)**; Completed & Verified (GPT-6.3 Astra PASS, 48/48 Vitest, release 0.8.0) | Owner |
| D-012 | Confined pirate-harbor mid-lane arena (1600×820), pirate captain Vaelor with fishing hook, and multi-layered deep-sea R execute SFX (100% original per D-002) | Resolved — **Approved (2026-12-20)**; Completed & Verified (GPT-6.3 Astra PASS, 48/48 Vitest, release 0.8.0) | Owner |
| D-013 | Integrate `qiyana-combo-trainer` as-is into RiftDodge (`#qiyana` route, Main Menu launcher, `Back to RiftDodge`), `Qiyana` name scoped exception to D-002 for this trainer, push `origin/main` for GitHub Pages playtest | Resolved — **Approved (2026-12-27)**; Completed & Verified (Ticket Reviewer APPROVED, 88/88 Vitest, release 0.9.0) | Owner |
| D-014 | 1:1 Summoner's Rift Mid Lane dimensions & painterly visuals, grounded 2.5D Qiyana & dummy models, expressive Q projectiles & W terrain-siphon VFX, 1080p SR camera + interactive minimap, `Shift + QWER` Quick Cast with Indicator | Resolved — **Approved (2026-12-27)**; implementation complete, pending Ticket Reviewer verification (release 0.10.0) | Owner |
| D-015 | 25-frame Davemon + owner Qiyana Mid VOD CV calibration: 56° pitch (`0.83`), painterly muted SR ground & sparse broken stones, tall unclipped S14 bushes, 56 u lifted cliff walls + pines, chunky braziers, 285 u Blue/Red T1 turrets + HP bars, 3/4 Qiyana in Ohmlatl ring + League self bar, 3/4 dummy + crimson Enemy bar w/ ticks & 220 ms drain, RMB click chevrons, serrated Grass Q canopy, additive Q/W/R VFX, League-typed damage numbers, blank-minimap fix (100% original per D-002/D-013) | Resolved — **Approved (2026-12-27)**; implementation complete, pending Ticket Reviewer verification (release 0.11.0) | Owner |
| M2/M3 scope | Which extension slots (additional champions, replay, custom drills) to prioritize after M1? | After M1 playtest | Owner |
