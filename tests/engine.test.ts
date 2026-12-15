import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createGameState,
  drainEvents,
  pointInExecuteX,
  spawnDummy,
  stepSimulation,
} from '../src/engine';
import {
  TICK_DT,
  TIER1_BOOTS_SPEED,
  type GameState,
  type InputCommand,
} from '../src/types/game';

/** Practice mode state with no starting dummies and no incoming fire. */
function makePractice(seed = 42): GameState {
  const state = createGameState('practice', 'standard', seed);
  state.dummies = [];
  state.incomingEnabled = false;
  state.spawnTimer = 1e9;
  return state;
}

/* ========================================================================== *
 * Movement
 * ========================================================================== */

describe('Tier-1-Boots movement & grounded footsteps', () => {
  it('starts at 355 MS, walks toward right-click moveTarget, emits footsteps, and stops on arrival', () => {
    const state = makePractice(7);
    expect(state.player.baseSpeed).toBe(TIER1_BOOTS_SPEED);
    expect(state.player.baseSpeed).toBe(355);
    expect(state.player.currentSpeed).toBe(355);

    const start = { ...state.player.pos };
    const destination = { x: start.x + 300, y: start.y };

    applyCommand(state, { type: 'move', worldPos: destination });
    expect(state.player.moveTarget).toEqual(destination);
    expect(state.player.isStopped).toBe(false);

    const moveEvents = drainEvents(state);
    expect(moveEvents.some((e) => e.type === 'move_click')).toBe(true);

    // Walk for 0.3s: 355 * 0.3 = 106.5 world units.
    stepSimulation(state, 0.3);
    expect(state.player.pos.x).toBeCloseTo(start.x + 106.5, 1);
    expect(state.player.pos.y).toBeCloseTo(start.y, 5);
    expect(state.player.currentSpeed).toBeCloseTo(355, 5);
    expect(state.player.isMoving).toBe(true);
    expect(state.player.moveTarget).toEqual(destination);
    expect(state.player.vel.x).toBeCloseTo(355, 4);

    // Grounded walking emits alternating footstep decals.
    expect(state.footsteps.length).toBeGreaterThan(0);
    const sides = new Set(state.footsteps.map((f) => f.side));
    expect(sides.has('left') || sides.has('right')).toBe(true);
    for (const foot of state.footsteps) {
      expect(foot.maxAge).toBeGreaterThan(0);
      expect(foot.age).toBeGreaterThanOrEqual(0);
    }

    // Finish the path: stops cleanly on arrival.
    stepSimulation(state, 1.0);
    expect(state.player.pos.x).toBeCloseTo(destination.x, 5);
    expect(state.player.pos.y).toBeCloseTo(destination.y, 5);
    expect(state.player.moveTarget).toBeNull();
    expect(state.player.isMoving).toBe(false);
    expect(state.player.vel).toEqual({ x: 0, y: 0 });
    expect(state.footsteps.length).toBeGreaterThanOrEqual(7);
  });

  it('clamps move targets inside the arena margin', () => {
    const state = makePractice(8);
    applyCommand(state, { type: 'move', worldPos: { x: -500, y: -500 } });
    expect(state.player.moveTarget).toEqual({ x: 36, y: 36 });
  });
});

/* ========================================================================== *
 * S key — immediate Stop
 * ========================================================================== */

describe('S key immediate stop', () => {
  it('zeroes velocity, clears orders, sets pose timer, emits stop_cmd, and stays put', () => {
    const state = makePractice(9);
    const start = { ...state.player.pos };
    applyCommand(state, { type: 'move', worldPos: { x: start.x + 600, y: start.y } });
    stepSimulation(state, 0.15);
    drainEvents(state);

    expect(state.player.isMoving).toBe(true);
    expect(state.player.vel.x).toBeGreaterThan(0);

    applyCommand(state, { type: 'stop' });

    expect(state.player.vel).toEqual({ x: 0, y: 0 });
    expect(state.player.moveTarget).toBeNull();
    expect(state.player.isMoving).toBe(false);
    expect(state.player.isStopped).toBe(true);
    expect(state.player.stopPoseTimer).toBeGreaterThan(0);
    expect(state.moveMarkers.some((m) => m.kind === 'stop')).toBe(true);

    const stopEvents = drainEvents(state);
    expect(stopEvents.some((e) => e.type === 'stop_cmd')).toBe(true);

    const stoppedAt = { ...state.player.pos };
    stepSimulation(state, 0.5);
    expect(state.player.pos).toEqual(stoppedAt);
    expect(state.player.isMoving).toBe(false);
    expect(state.player.vel).toEqual({ x: 0, y: 0 });
    expect(state.player.moveTarget).toBeNull();
    expect(state.player.isStopped).toBe(true);
  });
});

/* ========================================================================== *
 * Q — Tide Harpoon
 * ========================================================================== */

describe('Q Tide Harpoon', () => {
  it('tap release (<0.25s) fires a short-range tap skewer and emits q_cast', () => {
    const state = makePractice(11);
    const start = { ...state.player.pos };
    const aim = { x: start.x + 200, y: start.y };

    applyCommand(state, { type: 'q_press', worldPos: aim });
    expect(state.player.qCharging).toBe(true);
    const pressEvents = drainEvents(state);
    expect(pressEvents.some((e) => e.type === 'q_charge_start')).toBe(true);

    stepSimulation(state, 0.1);
    expect(state.player.qCharging).toBe(true);
    expect(state.player.qChargeTime).toBeCloseTo(0.1, 2);
    expect(state.player.qChargeTime).toBeLessThan(0.25);

    applyCommand(state, { type: 'q_release', worldPos: aim });

    expect(state.player.qCharging).toBe(false);
    expect(state.player.qCooldown).toBeGreaterThan(0);
    expect(state.stats.hooksFired).toBe(1);
    expect(state.harpoons.length).toBe(1);
    const harpoon = state.harpoons[0];
    expect(harpoon.isTapSkewer).toBe(true);
    expect(harpoon.maxRange).toBe(230);

    const releaseEvents = drainEvents(state);
    expect(releaseEvents.some((e) => e.type === 'q_cast')).toBe(true);
  });

  it('applies a 20% movement slow while charging Q', () => {
    const state = makePractice(12);
    applyCommand(state, { type: 'move', worldPos: { x: 1500, y: 700 } });
    applyCommand(state, { type: 'q_press', worldPos: { x: 1600, y: 700 } });

    stepSimulation(state, 0.1);
    expect(state.player.qCharging).toBe(true);
    expect(state.player.currentSpeed).toBeCloseTo(355 * 0.8, 3);
    expect(state.player.currentSpeed).toBeLessThan(state.player.baseSpeed);
  });

  it('scales hook range with charge time above the tap range', () => {
    const shortState = makePractice(13);
    applyCommand(shortState, { type: 'q_press', worldPos: { x: 1700, y: 700 } });
    stepSimulation(shortState, 0.4);
    applyCommand(shortState, { type: 'q_release', worldPos: { x: 1700, y: 700 } });

    const longState = makePractice(13);
    applyCommand(longState, { type: 'q_press', worldPos: { x: 1700, y: 700 } });
    stepSimulation(longState, 0.9);
    applyCommand(longState, { type: 'q_release', worldPos: { x: 1700, y: 700 } });

    const shortHook = shortState.harpoons[0];
    const longHook = longState.harpoons[0];
    expect(shortHook.isTapSkewer).toBe(false);
    expect(longHook.isTapSkewer).toBe(false);
    expect(shortHook.maxRange).toBeGreaterThan(230);
    expect(longHook.maxRange).toBeGreaterThan(shortHook.maxRange);
    expect(longHook.maxRange).toBeGreaterThan(360);
  });

  it('charged hook hits a dummy, pulls it toward the player, and records stats/events', () => {
    const state = makePractice(14);
    const start = { ...state.player.pos };
    const dummy = spawnDummy(state, {
      pos: { x: start.x + 450, y: start.y },
      hp: 900,
      strafeSpeed: 0,
    });

    applyCommand(state, { type: 'q_press', worldPos: dummy.pos });
    stepSimulation(state, 0.9);
    applyCommand(state, { type: 'q_release', worldPos: dummy.pos });

    expect(state.harpoons.length).toBe(1);
    expect(state.harpoons[0].isTapSkewer).toBe(false);
    expect(state.harpoons[0].maxRange).toBeGreaterThan(450);

    // Harpoon travels ~1120/s; hits within ~0.5s and pulls over 0.28s.
    stepSimulation(state, 0.5);

    expect(state.stats.hooksLanded).toBe(1);
    expect(dummy.hp).toBe(900 - 290);
    expect(dummy.hp).toBeLessThan(900);
    expect(dummy.alive).toBe(true);
    expect(dummy.pos.x).toBeLessThan(start.x + 450);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'q_cast')).toBe(true);
    expect(events.some((e) => e.type === 'q_hook_hit')).toBe(true);

    // Finish the pull: dummy settles 310 units closer to the player.
    stepSimulation(state, 0.4);
    expect(dummy.pos.x).toBeCloseTo(start.x + 450 - 310, 1);
    expect(state.stats.hooksLanded).toBe(1);
  });
});

/* ========================================================================== *
 * W — Abyssal Surge
 * ========================================================================== */

describe('W Abyssal Surge', () => {
  it('boosts movement speed by +40% and decays smoothly back to 355 MS', () => {
    const state = makePractice(21);
    applyCommand(state, { type: 'cast_w' });

    expect(state.player.wCooldown).toBeCloseTo(8.5, 5);
    expect(state.player.wActiveTimer).toBeCloseTo(4.0, 5);
    const surgeEvents = drainEvents(state);
    expect(surgeEvents.some((e) => e.type === 'w_surge')).toBe(true);

    stepSimulation(state, TICK_DT);
    const earlySpeed = state.player.currentSpeed;
    expect(earlySpeed).toBeGreaterThan(495);
    expect(earlySpeed).toBeLessThanOrEqual(355 * 1.4);
    expect(earlySpeed).toBeCloseTo(
      355 * (1 + 0.4 * (state.player.wActiveTimer / state.player.wDuration)),
      5,
    );

    stepSimulation(state, 2.0);
    const midSpeed = state.player.currentSpeed;
    expect(midSpeed).toBeLessThan(earlySpeed);
    expect(midSpeed).toBeGreaterThan(355);

    stepSimulation(state, 2.2);
    expect(state.player.currentSpeed).toBeCloseTo(355, 3);
    expect(state.player.wActiveTimer).toBe(0);
  });

  it('breaks the surge early when casting Q, E, or R', () => {
    const qState = makePractice(22);
    applyCommand(qState, { type: 'cast_w' });
    stepSimulation(qState, TICK_DT);
    expect(qState.player.wActiveTimer).toBeGreaterThan(0);
    applyCommand(qState, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    expect(qState.player.wActiveTimer).toBe(0);
    stepSimulation(qState, TICK_DT);
    expect(qState.player.currentSpeed).toBeLessThan(355);

    const eState = makePractice(23);
    applyCommand(eState, { type: 'cast_w' });
    stepSimulation(eState, TICK_DT);
    expect(eState.player.wActiveTimer).toBeGreaterThan(0);
    applyCommand(eState, { type: 'cast_e', worldPos: { x: 1400, y: 700 } });
    expect(eState.player.wActiveTimer).toBe(0);

    const rState = makePractice(24);
    applyCommand(rState, { type: 'cast_w' });
    stepSimulation(rState, TICK_DT);
    expect(rState.player.wActiveTimer).toBeGreaterThan(0);
    applyCommand(rState, { type: 'cast_r', worldPos: { x: 1300, y: 700 } });
    expect(rState.player.wActiveTimer).toBe(0);
  });
});

/* ========================================================================== *
 * E — Phantom Undertow
 * ========================================================================== */

describe('E Phantom Undertow', () => {
  it('dashes, spawns an echo, waits 0.85s, redirects return to the current player position, and stuns', () => {
    const state = makePractice(31);
    const start = { ...state.player.pos };

    applyCommand(state, { type: 'cast_e', worldPos: { x: start.x + 400, y: start.y } });
    expect(state.echoes.length).toBe(1);
    const echo = state.echoes[0];
    expect(echo.originPos).toEqual(start);
    expect(echo.maxDelay).toBeCloseTo(0.85, 5);
    expect(state.player.eDashTimer).toBeCloseTo(0.2, 5);

    const dashEvents = drainEvents(state);
    expect(dashEvents.some((e) => e.type === 'e_dash')).toBe(true);

    // Dash lasts 0.2s at 1450 u/s => 290 units to the right.
    stepSimulation(state, 0.2);
    expect(state.player.pos.x).toBeCloseTo(start.x + 290, 1);
    expect(state.player.pos.y).toBeCloseTo(start.y, 5);
    expect(state.echoes.length).toBe(1);
    expect(state.echoes[0].returning).toBe(false);

    // Reposition via Blink below the dash lane. The echo must redirect toward
    // the CURRENT player position, not the original dash return lane.
    applyCommand(state, { type: 'blink', worldPos: { x: start.x + 290, y: start.y + 300 } });
    expect(state.player.pos.x).toBeCloseTo(start.x + 290, 5);
    expect(state.player.pos.y).toBeCloseTo(start.y + 250, 5);

    // Place a dummy on the redirected return line (75% of the way to the player).
    const targetDummy = spawnDummy(state, {
      pos: { x: start.x + 290 * 0.75, y: start.y + 250 * 0.75 },
      hp: 900,
      strafeSpeed: 0,
    });

    // At 0.8s total elapsed the echo is still waiting at its origin.
    stepSimulation(state, 0.6);
    const waitingEcho = state.echoes[0];
    expect(waitingEcho.returning).toBe(false);
    expect(waitingEcho.pos.x).toBeCloseTo(start.x, 3);
    expect(waitingEcho.pos.y).toBeCloseTo(start.y, 3);
    expect(targetDummy.stunnedTimer).toBe(0);

    // Cross the 0.85s delay: the echo rushes along the redirected diagonal.
    stepSimulation(state, 0.15);
    const returningEcho = state.echoes[0];
    expect(returningEcho.returning).toBe(true);
    expect(returningEcho.pos.x).toBeGreaterThan(start.x);
    expect(returningEcho.pos.y).toBeGreaterThan(start.y);
    expect(returningEcho.pos.y).toBeLessThan(start.y + 250);

    // Let the echo sweep through the dummy and back to the player.
    stepSimulation(state, 0.35);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'e_echo_return')).toBe(true);
    expect(events.some((e) => e.type === 'e_stun')).toBe(true);
    expect(state.stats.stunsLanded).toBe(1);
    expect(targetDummy.stunnedTimer).toBeGreaterThan(0);
    expect(targetDummy.hp).toBe(900 - 180 + 0); // exactly one echo stun hit
  });
});

/* ========================================================================== *
 * R — Deep X Execute
 * ========================================================================== */

describe('R Deep X Execute', () => {
  it('pointInExecuteX matches both crossed diagonals and rejects points outside the arms', () => {
    const center = { x: 500, y: 500 };
    const armLength = 200;
    const armWidth = 30;

    // Center and both diagonals.
    expect(pointInExecuteX({ x: 500, y: 500 }, center, armLength, armWidth)).toBe(true);
    expect(pointInExecuteX({ x: 600, y: 600 }, center, armLength, armWidth)).toBe(true);
    expect(pointInExecuteX({ x: 400, y: 400 }, center, armLength, armWidth)).toBe(true);
    expect(pointInExecuteX({ x: 600, y: 400 }, center, armLength, armWidth)).toBe(true);
    expect(pointInExecuteX({ x: 400, y: 600 }, center, armLength, armWidth)).toBe(true);

    // Cardinal directions between the X arms are outside.
    expect(pointInExecuteX({ x: 600, y: 500 }, center, armLength, armWidth)).toBe(false);
    expect(pointInExecuteX({ x: 500, y: 600 }, center, armLength, armWidth)).toBe(false);
    expect(pointInExecuteX({ x: 500, y: 400 }, center, armLength, armWidth)).toBe(false);

    // Beyond the diagonal endpoint is outside.
    expect(pointInExecuteX({ x: 700, y: 700 }, center, armLength, armWidth)).toBe(false);

    // extraRadius widens the hit tolerance.
    expect(pointInExecuteX({ x: 530, y: 500 }, center, armLength, armWidth)).toBe(false);
    expect(pointInExecuteX({ x: 530, y: 500 }, center, armLength, armWidth, 10)).toBe(true);
  });

  it('executes a dummy below threshold, blinks to X center, grants reset window, and emits r_execute', () => {
    const state = makePractice(41);
    const dummy = spawnDummy(state, {
      pos: { x: 1300, y: 700 },
      hp: 300,
      strafeSpeed: 0,
    });
    expect(dummy.hp).toBeLessThanOrEqual(dummy.executeThreshold);

    applyCommand(state, { type: 'cast_r', worldPos: { x: 1300, y: 700 } });
    expect(state.executeZones.length).toBe(1);

    stepSimulation(state, 0.05);
    const castEvents = drainEvents(state);
    expect(castEvents.some((e) => e.type === 'r_cast')).toBe(true);
    expect(dummy.alive).toBe(true); // 0.4s telegraph delay not elapsed yet

    stepSimulation(state, 0.45);

    expect(dummy.alive).toBe(false);
    expect(dummy.hp).toBe(0);
    expect(state.stats.executesLanded).toBe(1);
    expect(state.stats.executeChain).toBe(1);
    expect(state.stats.maxExecuteChain).toBe(1);

    // Player blinks to the X center and gets a recast reset window.
    expect(state.player.pos.x).toBeCloseTo(1300, 5);
    expect(state.player.pos.y).toBeCloseTo(700, 5);
    expect(state.player.rResetTimer).toBeGreaterThan(0);
    expect(state.player.rResetCharges).toBe(1);
    expect(state.player.rCooldown).toBe(0);

    const executeEvents = drainEvents(state);
    expect(executeEvents.some((e) => e.type === 'r_execute')).toBe(true);
    expect(state.executeZones[0].executedCount).toBe(1);
  });

  it('deals damage without blinking or granting reset when the dummy is above threshold', () => {
    const state = makePractice(42);
    const dummy = spawnDummy(state, {
      pos: { x: 1300, y: 700 },
      hp: 900,
      strafeSpeed: 0,
    });
    expect(dummy.hp).toBeGreaterThan(dummy.executeThreshold);

    applyCommand(state, { type: 'cast_r', worldPos: { x: 1300, y: 700 } });
    drainEvents(state);
    stepSimulation(state, 0.5);

    expect(dummy.alive).toBe(true);
    expect(dummy.hp).toBe(900 - 260);
    expect(state.stats.executesLanded).toBe(0);
    expect(state.stats.executeChain).toBe(0);

    expect(state.player.pos.x).toBeCloseTo(1100, 5);
    expect(state.player.pos.y).toBeCloseTo(700, 5);
    expect(state.player.rResetTimer).toBe(0);
    expect(state.player.rResetCharges).toBe(0);
    expect(state.player.rCooldown).toBeGreaterThan(0);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'r_hit')).toBe(true);
    expect(events.some((e) => e.type === 'r_execute')).toBe(false);
  });
});

/* ========================================================================== *
 * F Blink, C Practice Reset, Determinism
 * ========================================================================== */

describe('F Blink & C Practice Cooldown Reset', () => {
  it('blinks up to range, spawns afterimages, grants brief invulnerability, and respects cooldown', () => {
    const state = makePractice(51);
    const start = { ...state.player.pos };

    applyCommand(state, { type: 'blink', worldPos: { x: 2000, y: 700 } });

    expect(state.player.pos.x).toBeCloseTo(start.x + 250, 5);
    expect(state.player.pos.y).toBeCloseTo(start.y, 5);
    expect(state.player.blinkCooldown).toBeCloseTo(10, 5);
    expect(state.player.afterimages.length).toBeGreaterThan(0);
    expect(state.player.invulnTimer).toBeGreaterThan(0);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'blink')).toBe(true);

    // Second blink is blocked while on cooldown.
    const before = { ...state.player.pos };
    applyCommand(state, { type: 'blink', worldPos: { x: 500, y: 700 } });
    expect(state.player.pos).toEqual(before);
    expect(drainEvents(state).some((e) => e.type === 'blink')).toBe(false);
  });

  it('C resets all cooldowns and restores HP in practice mode only', () => {
    const practice = makePractice(52);
    applyCommand(practice, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    applyCommand(practice, { type: 'q_release', worldPos: { x: 1300, y: 700 } });
    applyCommand(practice, { type: 'cast_w' });
    applyCommand(practice, { type: 'cast_e', worldPos: { x: 1400, y: 700 } });
    applyCommand(practice, { type: 'cast_r', worldPos: { x: 1200, y: 700 } });
    applyCommand(practice, { type: 'blink', worldPos: { x: 900, y: 700 } });
    practice.player.hp = 1;

    expect(practice.player.qCooldown).toBeGreaterThan(0);
    expect(practice.player.wCooldown).toBeGreaterThan(0);
    expect(practice.player.eCooldown).toBeGreaterThan(0);
    expect(practice.player.rCooldown).toBeGreaterThan(0);
    expect(practice.player.blinkCooldown).toBeGreaterThan(0);

    applyCommand(practice, { type: 'reset_cooldowns' });

    expect(practice.player.qCooldown).toBe(0);
    expect(practice.player.wCooldown).toBe(0);
    expect(practice.player.eCooldown).toBe(0);
    expect(practice.player.rCooldown).toBe(0);
    expect(practice.player.blinkCooldown).toBe(0);
    expect(practice.player.hp).toBe(practice.player.maxHp);

    // Non-practice modes do not allow free cooldown resets.
    const arena = createGameState('hook-arena', 'standard', 53);
    applyCommand(arena, { type: 'cast_w' });
    const wCooldownBefore = arena.player.wCooldown;
    expect(wCooldownBefore).toBeGreaterThan(0);
    applyCommand(arena, { type: 'reset_cooldowns' });
    expect(arena.player.wCooldown).toBe(wCooldownBefore);
  });

  it('replays identically from the same seed with identical commands', () => {
    const stateA = createGameState('hook-arena', 'standard', 1337);
    const stateB = createGameState('hook-arena', 'standard', 1337);

    const script: Record<number, InputCommand[]> = {
      0: [{ type: 'move', worldPos: { x: 1500, y: 820 } }],
      10: [{ type: 'q_press', worldPos: { x: 1500, y: 500 } }],
      30: [{ type: 'q_release', worldPos: { x: 1500, y: 500 } }],
      45: [{ type: 'cast_w' }],
      60: [{ type: 'cast_e', worldPos: { x: 1500, y: 700 } }],
      75: [{ type: 'stop' }],
      90: [{ type: 'cast_r', worldPos: { x: 1200, y: 700 } }],
      100: [{ type: 'blink', worldPos: { x: 900, y: 900 } }],
      110: [{ type: 'reset_cooldowns' }],
    };

    for (let tick = 0; tick < 120; tick++) {
      for (const cmd of script[tick] ?? []) {
        applyCommand(stateA, cmd);
        applyCommand(stateB, cmd);
      }
      stepSimulation(stateA, TICK_DT);
      stepSimulation(stateB, TICK_DT);
    }

    expect(stateA.tick).toBe(120);
    expect(stateA.tick).toBe(stateB.tick);
    expect(stateA.rngState).toBe(stateB.rngState);
    expect(stateA.player.pos).toEqual(stateB.player.pos);
    expect(stateA.player.vel).toEqual(stateB.player.vel);
    expect(stateA.stats).toEqual(stateB.stats);
    expect(stateA.dummies.map((d) => d.pos)).toEqual(stateB.dummies.map((d) => d.pos));
    expect(stateA.projectiles.length).toBe(stateB.projectiles.length);
    expect(stateA.projectiles.length).toBeGreaterThan(0);
    expect(stateA).toEqual(stateB);
  });
});
