# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down lane/rift arena at a Tier 1 boots feel (~355 MS) with an original Pyke-inspired kit: `Q` Tide Bolt (instant linear skillshot), `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute (1-shot inside X hitbox). Retain League-style mouse/stop controls, 100% original visuals/animations/audio, and pure-TS headless-testable simulation. Ship an M1/M2 playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **Completed & Verified — D-005 kit revision deployed**
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages; revision **D-005 Complete**
- Live URL: `https://joshuajt13.github.io/RiftDodge/`
- Approval: **APPROVED (D-001, 2026-12-15)**; **D-005 Approved (2026-12-16)** — owner verbatim: "make it so that Q is a projectile like ezreal Q and R 1 shots as well"
- Decisions: D-001 Approved (full build + GitHub Pages); D-002 zero-IP policy Accepted; D-003 forked stack Accepted; D-004 grounded movement + Q/W/E/R kit Accepted (Q superseded by D-005); D-005 Q Tide Bolt instant linear skillshot + R 1-shot execute Approved.
- Verification: **GPT-6.3 Astra PASS on D-005** — typecheck exit 0, 34/34 Vitest tests, build exit 0, `check-plan.py` exit 0.
- Deploy: D-005 build committed/pushed to `joshuajt13/RiftDodge` (`main`) and published to GitHub Pages.
- Blockers: none.

## Next Steps

1. Owner plays the deployed D-005 build and reports feedback.
2. Any further scope change requires a new `docs/DECISIONS.md` entry; refresh `plan.md` and run `python3 scripts/check-plan.py` before handoff/reset.

## Last Updated

- Date: 2026-12-16
- By: DeepSeek V4.1 Flash High (QA Engineer — Final Wrap-Up & Deploy)
- Milestone: M1/M2 — D-005 Completed & Verified
- Reason: Recorded D-005 as Completed & Verified (GPT-6.3 Astra PASS, 34/34 Vitest), cleared work in progress, committed and deployed to GitHub Pages.
