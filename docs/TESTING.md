# Testing — RiftDodge

## Strategy
| Layer | What it proves | Tooling | Owner |
| --- | --- | --- | --- |
| Documentation / plan audit (M0) | M0 docs are tailored, consistent, placeholder-free, and `plan.md` complies with Living Plan limits | `python3 scripts/check-plan.py`, placeholder audit, fork diff inspection, manual cross-doc review by verifier | GPT-6.3 Astra (`specialist-engineer`, independent verifier) |
| Unit / simulation (M1) | Grounded movement, Q/W/E/R kit state machines, geometry, execute thresholds, dummies, input mapping, and settings logic are correct headlessly | Vitest + `tsc --noEmit` | DeepSeek V4.1 Flash High (T-003, T-004, T-006); GPT-6.3 Astra verifies |
| Integration / build (M1) | Engine <-> input <-> renderer contracts work and the app builds | Vitest, Vite production build, configured verification scripts | DeepSeek V4.1 Flash High (T-006); GPT-6.3 Astra verifies |
| Headless browser playtest (M1) | Real browser load, grounded render, right-click move, `S` stop, Q/W/E/R activation, mode/settings flows, zero console/page errors | Headless Chrome (or equivalent headless browser) against the local preview build | T-006 implementer; GPT-6.3 Astra verifies |
| End-to-end (M2) | Broader browser flows: drills, combo chains, enemy skillshot pressure, telemetry | Playwright (added in M2; not configured in M0/M1) | Assigned M2 worker; GPT-6.3 Astra verifies |
| Manual QA (M1/M2) | UX feel: grounded walk, ~355 MS boots feel, right-click move, `S` response, ability feedback, cursor scale, camera speed, pointer-lock + fallback | Checklist recorded in task evidence | Implementer + independent verifier |

## M0 verification (T-001)
- Command: `python3 scripts/check-plan.py` from repo root. Must exit 0 with no warnings and report `plan.md` <= 100 lines and <= 6144 bytes; hard caps are 120 lines / 6144 bytes.
- Placeholder audit: scan every tailored doc (`README.md`, `AGENTS.md`, `docs/OWNER-REQUEST.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/TASKS.md`, `docs/TESTING.md`, `docs/HANDOFF.md`, `plan.md`) for angle-bracket template placeholders; zero must remain.
- Fork integrity checks:
  - `/Users/joshtamayo/Documents/RiftDodge` exists with fresh git repo on branch `main`, no commits required.
  - `.git`, `node_modules`, and `dist` were excluded from the copy; source `/Users/joshtamayo/Documents/DodgeTrainer` is unchanged.
  - No new RiftDodge application code exists in `src/`; forked `src/` and `tests/` are inherited DodgeTrainer baseline only.
  - Paseo project registration recorded in `docs/HANDOFF.md`.
- Cross-document consistency review by **GPT-6.3 Astra (`specialist-engineer`)**, who did not write the docs:
  - Same project identity (RiftDodge) and milestone labels M0/M1/M2/M3.
  - Same decisions D-001 (owner plan approval gate — Pending), D-002 (100% original visuals / zero-IP policy), D-003 (forked Vite + React + TypeScript + decoupled HTML5 2D Canvas architecture), D-004 (Tier-1-boots ~355 MS + grounded walking + low-key click indicator + Q/W/E/R kit contract).
  - Same task IDs T-001..T-006; T-002..T-006 marked `Blocked — awaiting D-001 owner approval`.
  - `docs/HANDOFF.md` and `plan.md` both state owner approval is PENDING and no new implementation may start.
- Gate: Astra must pass all M0 checks before Gemini 4 Neon presents the plan to the owner. No new app code is written in M0.

## M1 headless verification strategy (T-002..T-006)
All M1 checks run headlessly via configured `paseo.json` scripts (no manual GUI required for automated gates):
- `typecheck`: `tsc --noEmit` with strict TypeScript settings.
- `test`: Vitest run with real assertions (no placeholder or assertion-free tests).
- `build`: Vite production build succeeds with no errors.
- Headless browser playtest: launch the local preview build in headless Chrome (or equivalent), assert observable scene/UI behavior, and require zero console errors, zero page errors, and zero 404s.
- Zero-IP audit: automated scan of tracked assets and strings for forbidden copied League of Legends / Pyke / Riot Games / `loldodgegame` names or assets; fails loudly on any finding.

Required M1 test coverage:
- **Grounding / walking persistence**: champion world position advances on the ground plane with movement orders; gait phase and facing update with movement; no regression to floating/abstract-only presentation contract.
- **Tier-1-boots movespeed**: base movespeed defaults to ~355 MS equivalent, is tunable, and movement distance over fixed ticks matches expected speed; W interacts correctly with base movement.
- **Right-click move**: click-to-move orders set destination and move the champion toward it; queued orders are applied in order; hold/drag updates the destination.
- **`S` Stop**: pressing `S` immediately halts movement on the same tick and clears all queued movement orders; verified both in pure input mapping and in engine simulation.
- **`Q` Tide Harpoon**: tap releases a short-range skewer; hold charges range while slowing movement; release fires a piercing hook; first enemy hit is pulled toward the caster; second enemy behind first is not pulled; charge range clamps at max; swept collision prevents tunneling.
- **`W` Abyssal Surge**: cast applies +40% movespeed initially and decays to 0 over the buff duration; buff timer expires cleanly; active state exposes intensity for aura/camouflage ring; movement update uses the buffed speed.
- **`E` Phantom Undertow**: directional dash moves the champion the expected distance with arena clamping; spectral echo spawns at dash origin; after ~0.85s delay the echo returns along the line to the caster's current position; enemies intersecting the return line-sweep are stunned; each enemy is stunned at most once per echo.
- **`R` Deep X Execute**: X-shaped telegraph is placed at cursor center with ~0.4s delay; X hitbox equals union of two crossed rectangles (inside both arms, center, outside corners, edge cases); enemies at/below execute threshold are executed, enemies above threshold are not executed; caster blinks to X center on detonation; successful execute opens a recast reset window and expiry restores normal cooldown.
- **Enemy dummies**: dummies expose HP/max HP and execute threshold; HP bars reflect damage/execution; moving/dodging dummies follow deterministic seeded behavior.
- **Mouse settings persistence**: cursor scale, mouse speed/sensitivity, camera move speed, right-click move feel, movespeed tuning, cooldown-reset toggle, hitbox overlay, and customizable hotkeys round-trip through `localStorage`; defaults, validation/clamping, versioned schema, and corrupt-storage fallback are tested.
- **Pointer-lock + fallback**: input layer works with and without pointer lock; fallback path remains usable.
- **UI/component tests**: live settings drawer read/write, mode selection, ability HUD states, and post-run summary behavior (T-005).
- **Zero-IP asset audit**: automated scan of tracked assets and strings for forbidden copied assets/names; fails loudly on any finding.

## Headless browser playtest (M1)
- Launch the built app with a local preview server (e.g. Vite preview on a fixed port).
- Use headless Chrome (or equivalent headless browser automation available in the environment) to verify:
  - App loads with HTTP 200 and renders the grounded lane/rift scene and original Vaelor champion.
  - Right-click move moves the champion; the low-key ground click indicator appears; `S` immediately stops movement.
  - `Q` tap and hold/charge fire the hook with visible range/hook feedback; `W`/`E`/`R` trigger their respective original VFX and state changes; enemy dummies with execute-threshold HP bars are present and R executes an eligible dummy.
  - Settings drawer opens, changes persist across reload, and `Escape` pause/resume works where applicable.
  - Zero console errors, zero page errors, zero failed asset requests, zero external network requests.
- The headless playtest script/command must be real and passing before T-006 is marked Done; no placeholder script that reports success without assertions.

## M2 browser E2E strategy
- Browser E2E is deferred to M2 and will use **Playwright** with headless Chromium.
- Baseline M2 flows: Hook & Combo Arena with moving dodging dummies and incoming skillshots, Hook Precision Drill, E-Flash/Dash-Stun & R-Execute Reset Chain Drill, Free Practice Sandbox cooldown reset toggle, telemetry output, and settings persistence across reload.
- E2E tests must assert observable state/UI, not merely page load. No Playwright script is configured in M0/M1; any Playwright script appears only when M2 tests exist and pass.

## Independent verification
- Every task is checked by an agent that did **not** implement it. Astra verifies T-001 and M1/M2/M3 worker output; workers never verify their own slices.
- The verifier re-runs the stated checks from a clean state and inspects the diff, not just the report.
- The verifier may reject with reasons; rejection returns the task to `In progress` with named gaps.
- Gemini 4 Neon reviews verification evidence before marking a task or milestone done.
- M1 tasks remain blocked until D-001 owner approval is recorded; verification cannot waive the approval gate.

## Test configuration policy
- Do not ship tests that pass without asserting anything.
- Omit unconfigured test scripts from `paseo.json` or make them fail loudly until configured.
- Inherited `paseo.json` currently exposes 5 real scripts: `dev`, `test`, `typecheck`, `build`, `check-plan`. M0 does not modify them; M1 tasks may add real verification scripts only when they pass.
- No Playwright or other unconfigured E2E script is added in M0/M1; M1 uses a real headless browser playtest command as part of T-006.

## Evidence requirements
For each verification, capture:
- Command(s) run and the environment (OS, Node/npm versions for M1+)
- Result summary (pass/fail counts) and relevant output excerpt
- Diff or file/commit reference reviewed
- Screenshots or logs for UI/behavioral checks
- Verifier name, date, and verdict

## Release gate
A release needs: owner-approved scope (D-001 Accepted) · acceptance criteria met · independent verification passed for every released task · `python3 scripts/check-plan.py` passing · typecheck/test/build suites passing · headless browser playtest passing · zero-IP audit passing · no open `Blocked` tasks in released scope · no secrets in the tree · safeguards intact · release notes drafted.

## Regression and security checks
- Regression: Vitest unit/simulation suite, `tsc --noEmit`, Vite production build, zero-IP audit, headless browser playtest, and (from M2) Playwright E2E must pass before release.
- Security: no credentials in logs or commits; dependency and permission review; no disabled safeguards; `localStorage` handling tolerates corrupt data without breaking the app.

## Sign-off
| Item | Verifier | Date | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| T-001 M0 fork & plan tailoring | GPT-6.3 Astra (`specialist-engineer`) | Pending | Pending | Attach audit + `check-plan.py` output |
| T-002 M1 grounded arena, terrain & walking champion presentation | GPT-6.3 Astra (`specialist-engineer`) | Pending | Blocked (D-001) | — |
| T-003 M1 pure-TS champion kit engine | GPT-6.3 Astra (`specialist-engineer`) | Pending | Blocked (D-001) | — |
| T-004 M1 input, ability inputs & mouse settings | GPT-6.3 Astra (`specialist-engineer`) | Pending | Blocked (D-001) | — |
| T-005 M1 renderer, VFX/audio & UI/HUD | GPT-6.3 Astra (`specialist-engineer`) | Pending | Blocked (D-001) | — |
| T-006 M1 automated verification suite & headless playtest | GPT-6.3 Astra (`specialist-engineer`) | Pending | Blocked (D-001) | — |
