# Roadmap — RiftDodge

## Guiding sequence
Plan approval (M0) -> grounded arena, walking champion, and full Q/W/E/R kit (M1) -> training drills, combo chains, enemy pressure, and telemetry (M2) -> additional original champions, replay, and polish (M3). Each milestone ships only after independent verification (see `docs/TESTING.md`) and a recorded owner decision where scope changes.

## Milestones
| ID | Milestone | Outcome | Depends on | Exit criteria | Status |
| --- | --- | --- | --- | --- | --- |
| M0 | Plan Approval | Forked RiftDodge repo, tailored plan-first docs, explicit owner approval recorded; zero new application code | — | Fork copied excluding `.git`/`node_modules`/`dist`; fresh git repo on `main`; Paseo project registered; tailored docs, `plan.md`, `AGENTS.md`, `README.md` complete; independently verified by GPT-6.3 Astra; explicit owner approval recorded in `docs/HANDOFF.md` (D-001 Approved) | **Current — awaiting owner approval** |
| M1 | Grounded Arena, Tier-1-Boots Walking Champion & Full Q/W/E/R Kit | Playable grounded lane/rift arena with walking Vaelor champion, ~355 MS boots feel, Q/W/E/R kit, and enemy dummies with execute thresholds | M0 (D-001 Approved) | Grounded top-down 2.5D lane/rift terrain (stone/grass/river edge), walking gait + cast foot shadows, low-key ground click indicator; base movespeed ~355 MS tunable; Q Tide Harpoon tap/charge + range indicator + slow while charging + first-hit pull; W Abyssal Surge +40% decaying MS with mist/ripple aura + camouflage ring; E Phantom Undertow dash + ~0.85s delayed echo line-sweep stun; R Deep X Execute X telegraph ~0.4s + execute threshold + blink to center + recast reset window; enemy dummies with execute-threshold HP bars; League-style right-click move + `S` Stop + mouse settings + hitbox overlay retained; pure-TS engine; Vitest headless suite + `tsc --noEmit` + Vite build pass; independent review | Blocked — awaiting D-001 approval |
| M2 | Training Drills, E-Blink/Combo Chains, Enemy Skillshot Pressure & Telemetry | Structured training modes plus enemy pressure and performance telemetry | M1 | Hook & Combo Arena (moving dodging dummies with execute thresholds + incoming skillshots); Hook Precision Drill; E-Flash/Dash-Stun & R-Execute Reset Chain Drill; Free Practice Sandbox with cooldown reset toggle; hostile skillshot patterns; accuracy/chain/reaction telemetry; Playwright headless browser playtest; independent review | Blocked — depends on M1 |
| M3 | Additional Original Champions, Replay & Polish | Expanded roster, review tools, and release polish | M2 | Additional 100% original champions defined via data-driven kit registry; replay/slow-motion review using engine snapshots; audio/VFX/performance polish; full test suite + zero-IP audit; independent review | Blocked — depends on M2 |

## Releases
| Version | Scope | Verification | Release date | Notes |
| --- | --- | --- | --- | --- |
| v0.1 | M1 grounded arena, Vaelor Q/W/E/R kit, dummies with execute thresholds, retained League-style controls | Vitest headless suite + `tsc --noEmit` + Vite build + headless browser playtest + independent review | TBD | First playable RiftDodge milestone |
| v0.2 | M2 drills, E-Blink/combo chains, enemy skillshot pressure, telemetry | Vitest + headless browser E2E + independent review | TBD | Training-focused milestone |
| v0.3 | M3 additional original champions, replay, polish | Full suite + zero-IP audit + independent review | TBD | First stable release candidate |

## Dependencies between milestones
- M1 depends on M0 approval (D-001 Approved) — no new application code before owner approval.
- M1 engine (`src/engine/` ability state machines, dummy/execute model) and renderer terrain/walking contracts are prerequisites for M2 drills/telemetry and M3 champions/replay, so M1 must freeze its simulation event and champion-kit schema first.
- M2 modes reuse the M1 Q/W/E/R contract and dummy/skillshot registries; no mode may fork ability rule logic outside the engine.
- M3 champion registry consumes the M1/M2 ability-definition schema; each new champion must be 100% original per D-002.

## Deferred / not planned
- **Backend accounts / cloud persistence** — deferred because M1 is local-only and browser-storage first; revisit only if owner requests sync.
- **Multiplayer / netcode** — deferred because scope is single-player training; revisit after v0.3 if owner requests.
- **Mobile touch controls** — deferred because League-style right-click/mouse behavior is desktop-first; revisit after desktop polish.
- **Non-original asset pipelines** — prohibited by D-002.

## Change control
Scope changes require owner approval, then a `docs/DECISIONS.md` entry and a `docs/HANDOFF.md` update. No milestone moves without recorded approval.
