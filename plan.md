# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down drowned bay-harbor arena at a Tier 1 boots feel (~355 MS) with an original Pyke-inspired kit: `Q` Tide Bolt (instant linear skillshot), `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute (1-shot inside X hitbox). Retain League-style mouse/stop controls, 100% original visuals/animations/audio, and pure-TS headless-testable simulation. Ship an M1/M2 playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **D-007 Completed & Verified (release 0.4.0)** — full drowned bay-harbor & spectral sea-green visual/character overhaul (100% original), GPT-6.3 Astra PASS (36/36 Vitest, zero-IP source audit PASS)
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Live URL: `https://joshuajt13.github.io/RiftDodge/` (0.4.0 deploying)
- Approval: **APPROVED (D-001, 2026-12-15)**; D-005/D-006/D-007 approved 2026-12-16 — D-007 owner verbatim: "can we update the character and game to be fullly pyke themed. similar greens, bay harbor, sea themed, ocean stuff like that"
- Decisions: D-001 Approved; D-002 zero-IP policy Accepted; D-003 forked stack Accepted; D-004 grounded movement + Q/W/E/R kit (Q superseded by D-005); D-005 Q Tide Bolt + R 1-shot Approved; D-006 Zero Cooldowns toggle + Q cooldown 0.75s Completed & Verified; **D-007 drowned bay-harbor / spectral sea-green ocean overhaul Completed & Verified**.
- D-007 palette (`src/types/game.ts`): `VAELOR_CHAMPION` primary `#10b981`, secondary `#063b33`, accent `#e8b954`, execute `#f43f5e`; `GAME_MODES` accents `#2ef2b2`, `#e8b954`, `#f43f5e`, `#34d399`. Types, constants, mode IDs, keybinds untouched.
- D-002 compliance: 100% original procedural art and original names (Vaelor — Abyssal Harpooner; Tide Bolt, Abyssal Surge, Phantom Undertow, Deep X Execute); zero copied LoL/Pyke/Riot/Bilgewater assets, names, or audio.
- Verification: D-007 verified by GPT-6.3 Astra PASS — typecheck exit 0, 36/36 Vitest, build exit 0, `check-plan.py` exit 0, zero-IP source audit PASS.
- Blockers: none.

## Next Steps

1. Confirm 0.4.0 GitHub Pages deploy is live and fresh.
2. Owner playtests deployed build and reports feedback; any further scope change requires a new `docs/DECISIONS.md` entry.
3. M3 backlog: additional original champions, replay, polish.

## Last Updated

- Date: 2026-12-16
- By: QA & Docs worker
- Milestone: M1/M2 — D-007 Completed & Verified (release 0.4.0)
- Reason: D-007 wrap-up — GPT-6.3 Astra PASS (36/36 Vitest, zero-IP audit PASS); commit/push and Pages deploy initiated.
