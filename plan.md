# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down drowned bay-harbor arena with an original Pyke-inspired kit: `Q` Tide Bolt (instant linear skillshot), `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute (1-shot inside X hitbox). Retain League-style mouse/stop controls, 100% original visuals/animations/audio, and pure-TS headless-testable simulation. Ship an M1/M2 playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **D-008 Completed & Verified (release 0.5.0)** — Tier 1 boots speed recalibration (220 MS) & Q near-instant (0.18s) insta-kill bolt, GPT-6.3 Astra PASS (36/36 Vitest)
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Live URL: `https://joshuajt13.github.io/RiftDodge/` (0.5.0)
- Approval: **APPROVED (D-001, 2026-12-15)**; D-005/D-006/D-007 approved 2026-12-16; **D-008 approved 2026-12-19** — owner verbatim: "initial movespeed is way too fast. it should be closer to tier 1 boots in league. the Q auto attack CD should be near instant and insta kill as well"
- Decisions: D-001 Approved; D-002 zero-IP Accepted; D-003 forked stack Accepted; D-004 grounded movement + Q/W/E/R kit (Q superseded by D-005); D-005 Q Tide Bolt + R 1-shot Approved; D-006 Zero Cooldowns toggle + Q cooldown 0.75s Completed & Verified (0.3.0); D-007 drowned bay-harbor overhaul Completed & Verified (0.4.0); **D-008 220 MS + Q 0.18s insta-kill Completed & Verified (0.5.0)**.
- D-008 delivered values: `TIER1_BOOTS_SPEED = 220` world px/s (League Tier 1 boots pacing on 30px-diameter canvas); `Q_MAX_COOLDOWN = 0.18`s; Q insta-kills any alive dummy on hit while keeping nearest-hit stopping and 1.0s W/E/R cooldown refund.
- D-007 palette (`src/types/game.ts`) intact: `VAELOR_CHAMPION` primary `#10b981`, secondary `#063b33`, accent `#e8b954`, execute `#f43f5e`; `GAME_MODES` accents `#2ef2b2`, `#e8b954`, `#f43f5e`, `#34d399`.
- D-002 compliance: 100% original procedural art and original names (Vaelor — Abyssal Harpooner; Tide Bolt, Abyssal Surge, Phantom Undertow, Deep X Execute); zero copied LoL/Pyke/Riot/Bilgewater assets, names, or audio.
- Verification: **D-008 GPT-6.3 Astra PASS** — typecheck exit 0, 36/36 Vitest, build exit 0, `check-plan.py` exit 0; prior D-007 zero-IP audit PASS.
- Blockers: none.

## Next Steps

1. Confirm 0.5.0 GitHub Pages deploy is live and fresh.
2. Owner playtests deployed D-008 (0.5.0) build and reports feedback; any further scope changes require a new `docs/DECISIONS.md` entry.
3. M3 backlog: additional original champions, replay, polish.

## Last Updated

- Date: 2026-12-19
- By: QA & Docs worker
- Milestone: M1/M2 — D-008 Completed & Verified (release 0.5.0)
- Reason: D-008 wrap-up — GPT-6.3 Astra PASS (36/36 Vitest); commit/push and Pages deploy initiated.
