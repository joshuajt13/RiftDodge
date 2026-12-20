# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down drowned bay-harbor arena with an original Pyke-inspired kit: `Q` Tide Bolt (instant linear skillshot), `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute (1-shot inside X hitbox). Retain League-style mouse/stop controls, 100% original visuals/animations/audio, and pure-TS headless-testable simulation. Ship an M1/M2 playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **D-011 + D-012 Completed & Verified** (release **0.8.0**)
  - D-011: closer on-screen ambushers (`stopPos` ~240–300px, spawn ~520–600px), slower Mist Stalker spear (~41% slower, base `390`), dashed tracking lines removed with obvious facing cues (silhouette, weapon orientation, forward foot chevron), `+{points}` kill popup replacing `'1-SHOT!'`.
  - D-012: confined pirate-harbor mid-lane arena (`1600×820`), pirate captain Vaelor with fishing hook, multi-layered deep-sea R execute SFX — all 100% original per D-002.
- Latest release: **0.8.0** — GPT-6.3 Astra PASS (typecheck exit 0, 48/48 Vitest, build exit 0, `check-plan.py` exit 0, zero-IP audit PASS)
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Live URL: `https://joshuajt13.github.io/RiftDodge/` (0.8.0 — D-011 + D-012)
- Approval: **APPROVED (D-001, 2026-12-15)**; D-005–D-007 approved 2026-12-16; D-008/D-009 approved 2026-12-19; D-010 approved 2026-12-20; **D-011 & D-012 approved 2026-12-20, now Completed & Verified**
- Decisions: D-001 Approved; D-002 zero-IP Accepted; D-003 forked stack Accepted; D-004 grounded movement + Q/W/E/R kit (Q superseded by D-005); D-005 Q Tide Bolt + R 1-shot Approved; D-006 Zero Cooldowns + Q 0.75s Verified (0.3.0); D-007 drowned bay-harbor overhaul Verified (0.4.0); D-008 220 MS + Q 0.18s insta-kill Verified (0.5.0); D-009 Verified (0.6.0); D-010 Verified (0.7.0); **D-011 & D-012 Verified (0.8.0)**.
- D-008 delivered values (in force): `TIER1_BOOTS_SPEED = 220` world px/s; `Q_MAX_COOLDOWN = 0.18`s; Q insta-kills any alive dummy on hit, stops on nearest hit, refunds 1.0s W/E/R.
- D-007 palette (`src/types/game.ts`) intact: `VAELOR_CHAMPION` primary `#10b981`, secondary `#063b33`, accent `#e8b954`, execute `#f43f5e`; `GAME_MODES` accents `#2ef2b2`, `#e8b954`, `#f43f5e`, `#34d399`.
- D-002 compliance: 100% original procedural art and original names (Vaelor — Abyssal Harpooner; Tide Bolt, Abyssal Surge, Phantom Undertow, Deep X Execute; Ironclad Dredger + `grab_arm`, Mist Stalker + `spear` — Blitzcrank/Nidalee mechanical inspiration only); zero copied LoL/Pyke/Riot/Bilgewater assets, names, or audio (Summoner's Rift/Bilgewater/Pyke are mood/mechanical inspiration only).
- Blockers: none.

## Next Steps

1. Verify GitHub Pages deploy of 0.8.0 and hand to owner for playtest.
2. M3 backlog: additional original champions, replay, polish.

## Last Updated

- Date: 2026-12-20
- By: QA & Docs worker
- Milestone: M1/M2 — D-011 & D-012 Completed & Verified, release 0.8.0
- Reason: Recorded D-011 + D-012 GPT-6.3 Astra PASS (48/48 Vitest), release 0.8.0, and deploy wrap-up.
