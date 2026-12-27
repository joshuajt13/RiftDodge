# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) fights in a grounded top-down pirate-harbor mid-lane with an original Pyke-inspired kit (`Q` Tide Bolt, `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute), League-style controls, 100% original visuals/animations/audio (with the scoped `Qiyana` trainer exception in D-013), and pure-TS headless-testable simulation. Ship a playable build to GitHub Pages. The integrated `#qiyana` Qiyana Combo Trainer is a 1:1 Summoner's Rift Mid Lane trainer (D-014), VOD-calibrated for 56° pitch realism under D-015.

## Current State

- Phase: **D-014 + D-015 Completed & Verified — Release 0.11.0 Shipped**
  - **Ticket Reviewer APPROVED** D-014 + D-015: 110/110 Vitest, `typecheck` exit 0, `build` exit 0, `check-plan.py` exit 0, 4 live 1280×720 Playwright screenshots visually verified APPROVED.
  - D-015 (25-frame Davemon + owner Qiyana Mid VOD CV calibration; 100% original procedural Canvas 2D per D-002/D-013):
    - Camera: `CAMERA_PITCH_Y_SCALE = 0.83` (`scaleY = scale * 0.83`), `DEFAULT_VIEW_HEIGHT_U = 1350` retained → `2400×1626.5 u` visible ground at zoom 1.0, exact `worldToScreen` ↔ `canvasToWorld` round-trip, `atan(0.83) ≈ 39.69°` lane diagonal, `scaleWorldX/Y` + `traceGroundCircle`.
    - Arena: painterly muted SR meadow/earth, sparse broken flagstones + seamless sunken center relief, cool ambient shadows, deep-teal reflective river (no dashed foam), tall unclipped swaying S14 bushes, `56 u` lifted craggy cliff walls + pine canopies, chunky 2.5D brazier shrines, towering `285 u` 2.5D Blue/Red T1 turrets + elliptical `838.4 u` rings + HP bars.
    - Characters/UX/VFX: compact 3/4 Qiyana inside centered Ohmlatl ring + League self HP/mana/level bar; 3/4 Target Dummy + always-crimson Enemy HP bar (100/1000-HP ticks, 50% execute notch, CC bar, 220 ms drain trail); standard 108 px bars; RMB green/red converging click chevrons; translucent serrated Grass Q canopy; additive Q/W/R VFX polish; League-typed damage numbers; duplicate W siphon + guided-label overlap fixes.
    - Minimap fix: `#1c2420` backing plate drawn before content; no opaque blank fill after viewport box; calibrated palette.
  - D-014 (0.10.0): 1:1 Summoner's Rift Mid Lane (22 zones, exact SR coords/turret constants, Qiyana stat audit, 1080p camera + interactive minimap, painterly SR arena/models/VFX, `Shift+QWER` Quick Cast with Indicator).
  - Tests: 110/110 Vitest across 5 files (`tests/qiyana-camera.test.ts` updated for pitch-foreshortened visible-world expectations plus `scaleY`, pitch round-trip, 39.69° diagonal, and mock-context minimap non-overwrite regression tests).
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Live URL: `https://joshuajt13.github.io/RiftDodge/` (`#qiyana` opens the Qiyana Combo Trainer)
- Approval: **D-001 APPROVED (2026-12-15)**; D-005–D-015 approved & verified.
- Decisions: D-001–D-015 Verified; **D-014 + D-015 Completed & Verified (0.11.0)**.
- D-008 values in force: `TIER1_BOOTS_SPEED = 220` world px/s; `Q_MAX_COOLDOWN = 0.18`s; Q insta-kills any alive dummy on hit, stops on nearest hit, refunds 1.0s W/E/R.
- D-013 in force: `Qiyana` trainer integrated under `#qiyana` with scoped D-002 naming exception; all `src/qiyana/render/` art remains 100% original procedural Canvas 2D.
- Blockers: none.

## Next Steps

1. Monitor GitHub Pages deploy of release 0.11.0 (`https://joshuajt13.github.io/RiftDodge/#qiyana`) for owner playtest.
2. M3 backlog: additional original champions, replay, polish.

## Last Updated

- Date: 2026-12-27
- By: Main Swarm Worker (final release wrap-up)
- Milestone: D-014 + D-015 Completed & Verified — release 0.11.0 committed and pushed to `origin/main`
- Reason: Ticket Reviewer APPROVED (110/110 Vitest, typecheck/build/check-plan exit 0, 4 live 1280×720 screenshots verified); docs refreshed, release pushed.
