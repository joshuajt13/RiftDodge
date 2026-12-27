# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down drowned pirate-harbor mid-lane arena with an original Pyke-inspired kit: `Q` Tide Bolt (instant linear skillshot), `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute (1-shot inside X hitbox). Retain League-style mouse/stop controls, 100% original visuals/animations/audio (with the scoped `Qiyana` trainer exception in D-013), and pure-TS headless-testable simulation. Ship a playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **D-013 Completed & Verified** (release **0.9.0**)
  - D-013: `qiyana-combo-trainer` integrated into RiftDodge as-is — `src/qiyana/` (sim, render, input, audio, UI), `src/components/QiyanaTrainerView.tsx`, `#qiyana` hash route + Main Menu launcher, `Back to RiftDodge` return button. The `Qiyana` name is a scoped exception to D-002 for this trainer only.
  - Verification: Ticket Reviewer **APPROVED**; typecheck exit 0, **88/88 Vitest** (4 files), build exit 0, `check-plan.py` exit 0.
- Latest release: **0.9.0** — committed and pushed to `origin/main` for GitHub Pages playtest.
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Live URL: `https://joshuajt13.github.io/RiftDodge/` (`#qiyana` opens the Qiyana Combo Trainer)
- Approval: **D-001 APPROVED (2026-12-15)**; D-005–D-012 approved and verified; **D-013 Approved (2026-12-27) by owner** (integrate `qiyana-combo-trainer` as-is incl. `Qiyana` name for this trainer; push to `origin/main` for playtest).
- Decisions: D-001–D-012 Verified; **D-013 Completed & Verified (0.9.0)**.
- D-008 values in force: `TIER1_BOOTS_SPEED = 220` world px/s; `Q_MAX_COOLDOWN = 0.18`s; Q insta-kills any alive dummy on hit, stops on nearest hit, refunds 1.0s W/E/R.
- D-012 in force: confined pirate-harbor mid-lane arena (`1600×820`), pirate captain Vaelor with fishing hook, multi-layered deep-sea R execute SFX.
- D-002 compliance: 100% original procedural art/audio and original names for RiftDodge content (Vaelor, Tide Bolt, Abyssal Surge, Phantom Undertow, Deep X Execute, Ironclad Dredger, Mist Stalker). D-013 scopes the imported `Qiyana` Combo Trainer name/content as-is as a documented exception for that trainer.
- Blockers: none.

## Next Steps

1. Verify GitHub Pages deploy of 0.9.0 (`#qiyana` route + Main Menu launcher) and hand to owner for playtest.
2. M3 backlog: additional original champions, replay, polish.

## Last Updated

- Date: 2026-12-27
- By: Main Swarm Worker
- Milestone: D-013 Qiyana Combo Trainer integration, release 0.9.0
- Reason: Recorded owner approval, refreshed docs, verified checks, and pushed 0.9.0 to `origin/main`.
