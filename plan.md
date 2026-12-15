# Plan — RiftDodge

Living plan for this project. First file read at task start; refresh before every handoff or reset. Prune completed items instead of appending. Historical detail belongs in `docs/HANDOFF.md` or `docs/DECISIONS.md`.

Caps (enforced): **120 lines** and **6 KB (6144 bytes)**. Soft warning above **100 lines**. Run `python3 scripts/check-plan.py` to verify.

## Goal

Build RiftDodge: an original browser-based grounded lane-combat and skillshot trainer forked from DodgeTrainer. A walking champion (Vaelor — Abyssal Harpooner) moves on a grounded top-down lane/rift arena at a Tier 1 boots feel (~355 MS) with an original Pyke-inspired kit: `Q` Tide Harpoon, `W` Abyssal Surge, `E` Phantom Undertow, `R` Deep X Execute. Retain League-style mouse/stop controls, 100% original visuals/animations/audio, and pure-TS headless-testable simulation. Ship an M1/M2 playable build to GitHub Pages for the owner's playtest.

## Current State

- Phase: **Playtest Ready (Astra PASS + GitHub Pages)**
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Live URL: `https://joshuajt13.github.io/RiftDodge/`
- Approval: **APPROVED (D-001, 2026-12-15)** — owner verbatim: "yes push it, and the yes the plan is approved and can be built and please upload to github pages for my playtest"
- Decisions: D-001 Approved (full build + GitHub Pages); D-002 zero-IP policy Accepted; D-003 forked stack Accepted; D-004 grounded movement + Q/W/E/R kit contract Accepted.
- Verification: **GPT-6.3 Astra PASS** — typecheck exit 0, 33/33 Vitest tests, build exit 0, 0 console/page/404/external errors in headless Chrome, all Q/W/E/R/S/RMB/Settings/Escape checks verified.
- Deploy: committed, pushed to `joshuajt13/RiftDodge` (`main`), GitHub Pages workflow build type enabled, deployment workflow running/verified.
- Blockers: none.

## Next Steps

1. Confirm GitHub Pages deployment green and live HTTP 200 for `/` and `/favicon.svg`.
2. Hand off to owner for GitHub Pages playtest at `https://joshuajt13.github.io/RiftDodge/`.
3. Collect owner playtest feedback; any changes require a new `docs/DECISIONS.md` entry before implementation (M3: more champions, replay, polish).
4. Refresh `plan.md` and re-run `python3 scripts/check-plan.py` before any future handoff/reset.

## Last Updated

- Date: 2026-12-15
- By: DeepSeek V4.1 Flash High (Final Wrap-Up & GitHub Pages Publish Worker)
- Milestone: M1/M2 — Grounded Pyke-Inspired Playable Build + GitHub Pages
- Reason: Recorded Astra Chrome playtest PASS, 33/33 Vitest tests, commit and GitHub Pages publish for owner playtest.
