# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down lane/rift arena at a Tier 1 boots feel (~355 MS) with an original Pyke-inspired kit: `Q` Tide Bolt (instant linear skillshot), `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute (1-shot inside X hitbox). Retain League-style mouse/stop controls, 100% original visuals/animations/audio, and pure-TS headless-testable simulation. Ship an M1/M2 playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **D-006 Completed & Verified (release 0.3.0)**
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages; D-005 Complete, **D-006 Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest)**
- Live URL: `https://joshuajt13.github.io/RiftDodge/` (D-006 / 0.3.0 deploying)
- Approval: **APPROVED (D-001, 2026-12-15)**; **D-005 Approved (2026-12-16)**; **D-006 Approved (2026-12-16)** — owner verbatim: "put a toggle on for zero cooldowns on abilities and make the Q cooldown the same as like an auto attack cool down."
- Decisions: D-001 Approved (full build + GitHub Pages); D-002 zero-IP policy Accepted; D-003 forked stack Accepted; D-004 grounded movement + Q/W/E/R kit Accepted (Q superseded by D-005); D-005 Q Tide Bolt instant linear skillshot + R 1-shot execute Approved; D-006 Zero Cooldowns toggle (HUD all modes + Settings, persistent `zeroCooldowns`) + Q cooldown `Q_MAX_COOLDOWN = 0.75`s Approved.
- Verification: D-005 verified by GPT-6.3 Astra PASS (typecheck exit 0, 34/34 Vitest, build exit 0, `check-plan.py` exit 0); D-006 verified by GPT-6.3 Astra PASS (typecheck/build/check-plan exit 0, 36/36 Vitest).
- Deploy: D-005 build live on GitHub Pages; D-006 (0.3.0) pushed to main; GitHub Pages deploy in progress.
- Blockers: none.

## Next Steps

1. Confirm 0.3.0 GitHub Pages deploy is live.
2. Owner playtests deployed build and reports feedback; any further scope change requires a new `docs/DECISIONS.md` entry.

## Last Updated

- Date: 2026-12-16
- By: Wrap-up worker
- Milestone: M1/M2 — D-006 Completed & Verified
- Reason: D-006 Completed & Verified (GPT-6.3 Astra PASS, 36/36 Vitest); release 0.3.0 pushed.
