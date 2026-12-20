import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createGameState,
  dist,
  drainEvents,
  MIN_DUMMY_SPAWN_DIST,
  pointInExecuteX,
  spawnAmbusher,
  spawnBolt,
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
  it('uses the confined 1600×820 mid-lane arena', () => {
    const state = makePractice(6);
    expect(state.arenaWidth).toBe(1600);
    expect(state.arenaHeight).toBe(820);
  });

  it('starts at 220 MS, walks toward right-click moveTarget, emits footsteps, and stops on arrival', () => {
    const state = makePractice(7);
    expect(state.player.baseSpeed).toBe(TIER1_BOOTS_SPEED);
    expect(state.player.baseSpeed).toBe(220);
    expect(state.player.currentSpeed).toBe(220);

    const start = { ...state.player.pos };
    const destination = { x: start.x + 300, y: start.y };

    applyCommand(state, { type: 'move', worldPos: destination });
    expect(state.player.moveTarget).toEqual(destination);
    expect(state.player.isStopped).toBe(false);

    const moveEvents = drainEvents(state);
    expect(moveEvents.some((e) => e.type === 'move_click')).toBe(true);

    // Walk for 0.3s: 220 * 0.3 = 66 world units.
    stepSimulation(state, 0.3);
    expect(state.player.pos.x).toBeCloseTo(start.x + 66, 1);
    expect(state.player.pos.y).toBeCloseTo(start.y, 5);
    expect(state.player.currentSpeed).toBeCloseTo(220, 5);
    expect(state.player.isMoving).toBe(true);
    expect(state.player.moveTarget).toEqual(destination);
    expect(state.player.vel.x).toBeCloseTo(220, 4);

    // Grounded walking emits alternating footstep decals.
    expect(state.footsteps.length).toBeGreaterThan(0);
    const sides = new Set(state.footsteps.map((f) => f.side));
    expect(sides.has('left') || sides.has('right')).toBe(true);
    for (const foot of state.footsteps) {
      expect(foot.maxAge).toBeGreaterThan(0);
      expect(foot.age).toBeGreaterThanOrEqual(0);
    }

    // Finish the path (300 / 220 ≈ 1.364s total): stops cleanly on arrival.
    stepSimulation(state, 1.5);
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
 * Q — Tide Bolt
 * ========================================================================== */

describe('Q Tide Bolt', () => {
  it('fires immediately on q_press as a linear bolt and emits q_cast', () => {
    const state = makePractice(11);
    const start = { ...state.player.pos };
    const aim = { x: start.x + 400, y: start.y };

    applyCommand(state, { type: 'q_press', worldPos: aim });

    expect(state.player.qCharging).toBe(false);
    expect(state.player.qChargeTime).toBe(0);
    expect(state.player.qCooldown).toBe(0.18);
    expect(state.player.qMaxCooldown).toBe(0.18);
    expect(state.stats.hooksFired).toBe(1);
    expect(state.harpoons.length).toBe(1);

    const bolt = state.harpoons[0];
    expect(bolt.maxRange).toBe(820);
    expect(bolt.speed).toBe(1650);
    expect(bolt.radius).toBe(16);
    expect(bolt.isTapSkewer).toBe(false);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'q_cast')).toBe(true);
    expect(events.some((e) => e.type === 'q_charge_start')).toBe(false);

    // No release is needed; a redundant q_release is a no-op.
    applyCommand(state, { type: 'q_release', worldPos: aim });
    expect(state.harpoons.length).toBe(1);
    expect(state.stats.hooksFired).toBe(1);
  });

  it('does not slow movement while moving and casting Q', () => {
    const state = makePractice(12);
    const start = { ...state.player.pos };
    applyCommand(state, { type: 'move', worldPos: { x: start.x + 400, y: start.y } });
    applyCommand(state, { type: 'q_press', worldPos: { x: start.x + 400, y: start.y } });

    stepSimulation(state, 0.1);
    expect(state.player.qCharging).toBe(false);
    expect(state.player.currentSpeed).toBe(220);
    expect(state.player.pos.x).toBeCloseTo(start.x + 22, 1);
    expect(state.player.isMoving).toBe(true);
  });

  it('insta-kills the nearest dummy, does not pull, stops on first hit, refunds 1.0s of active cooldowns, and emits q_hook_hit', () => {
    const state = makePractice(14);
    const start = { ...state.player.pos };

    // Put W, E, and R on cooldown so the Q hit refund is measurable for all four.
    applyCommand(state, { type: 'cast_w' });
    applyCommand(state, { type: 'cast_r', worldPos: { x: 300, y: 200 } });
    applyCommand(state, { type: 'cast_e', worldPos: { x: start.x, y: start.y + 300 } });
    stepSimulation(state, 0.21); // finish the E dash

    const playerPos = { ...state.player.pos };
    const first = spawnDummy(state, {
      pos: { x: playerPos.x + 80, y: playerPos.y },
      hp: 900,
      strafeSpeed: 0,
    });
    const second = spawnDummy(state, {
      pos: { x: playerPos.x + 160, y: playerPos.y },
      hp: 900,
      strafeSpeed: 0,
    });
    const firstPos = { ...first.pos };
    const secondPos = { ...second.pos };

    applyCommand(state, { type: 'q_press', worldPos: first.pos });
    expect(state.player.qCooldown).toBe(0.18);

    let beforeHit = {
      q: state.player.qCooldown,
      w: state.player.wCooldown,
      e: state.player.eCooldown,
      r: state.player.rCooldown,
    };
    for (let tick = 0; tick < 20 && state.stats.hooksLanded === 0; tick++) {
      beforeHit = {
        q: state.player.qCooldown,
        w: state.player.wCooldown,
        e: state.player.eCooldown,
        r: state.player.rCooldown,
      };
      stepSimulation(state, TICK_DT);
    }

    expect(state.stats.hooksLanded).toBe(1);
    expect(state.stats.hooksFired).toBe(1);
    // Q retains its steady 0.18s auto-attack cooldown (elapsed time only, no self-refund).
    expect(state.player.qCooldown).toBeCloseTo(Math.max(0, beforeHit.q - TICK_DT), 5);
    // Q hit refunds 1.0s off W, E, and R cooldowns.
    expect(state.player.wCooldown).toBeCloseTo(Math.max(0, beforeHit.w - TICK_DT - 1), 5);
    expect(state.player.eCooldown).toBeCloseTo(Math.max(0, beforeHit.e - TICK_DT - 1), 5);
    expect(state.player.rCooldown).toBeCloseTo(Math.max(0, beforeHit.r - TICK_DT - 1), 5);

    // Insta-kill, no pull, and stops on the first dummy (no pierce to the second).
    expect(first.hp).toBe(0);
    expect(first.alive).toBe(false);
    expect(first.pulledTimer).toBe(0);
    expect(first.pos).toEqual(firstPos);
    expect(second.hp).toBe(900);
    expect(second.alive).toBe(true);
    expect(second.pos).toEqual(secondPos);
    expect(state.harpoons.length).toBe(0);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'q_cast')).toBe(true);
    const hookHit = events.find((e) => e.type === 'q_hook_hit');
    expect(hookHit).toBeDefined();
    if (hookHit && hookHit.type === 'q_hook_hit') {
      expect(hookHit.value).toBe(220);
    }
  });

  it('hits the physically nearer dummy when two dummies intersect the bolt in the same step, even if the farther dummy is earlier in state.dummies', () => {
    const state = makePractice(16);
    const start = { ...state.player.pos };

    // Both dummies sit along the bolt's path and are within hit range of the
    // very first TICK_DT travel segment. Spawn the FARTHER dummy first so the
    // array order would otherwise favor it.
    const farther = spawnDummy(state, {
      pos: { x: start.x + 65, y: start.y },
      hp: 900,
      strafeSpeed: 0,
    });
    const nearer = spawnDummy(state, {
      pos: { x: start.x + 40, y: start.y },
      hp: 900,
      strafeSpeed: 0,
    });
    expect(state.dummies.indexOf(farther)).toBeLessThan(state.dummies.indexOf(nearer));

    applyCommand(state, { type: 'q_press', worldPos: { x: start.x + 400, y: start.y } });
    stepSimulation(state, TICK_DT);

    expect(nearer.hp).toBe(0);
    expect(nearer.alive).toBe(false);
    expect(farther.hp).toBe(900);
    expect(farther.alive).toBe(true);
    expect(state.stats.hooksLanded).toBe(1);
  });

  it('clamps cooldown refunds at zero', () => {
    const state = makePractice(15);
    const start = { ...state.player.pos };
    const dummy = spawnDummy(state, {
      pos: { x: start.x + 60, y: start.y },
      hp: 900,
      strafeSpeed: 0,
    });

    applyCommand(state, { type: 'q_press', worldPos: dummy.pos });
    state.player.wCooldown = 0.5;
    state.player.eCooldown = 0.25;
    state.player.rCooldown = 0.4;

    stepSimulation(state, 0.1); // hit occurs on the first tick
    expect(state.stats.hooksLanded).toBe(1);
    expect(state.player.qCooldown).toBeCloseTo(0.18 - 0.1, 2);
    expect(state.player.wCooldown).toBe(0);
    expect(state.player.eCooldown).toBe(0);
    expect(state.player.rCooldown).toBe(0);
  });
});

/* ========================================================================== *
 * D-006 — zeroCooldowns toggle
 * ========================================================================== */

describe('set_zero_cooldowns toggle', () => {
  it('clears cooldowns immediately while paused, keeps casts at zero while enabled, and restores 0.18s Q cooldown when disabled', () => {
    const state = makePractice(17);
    expect(state.zeroCooldowns).toBe(false);

    // Put all five abilities on cooldown.
    applyCommand(state, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    applyCommand(state, { type: 'cast_w' });
    applyCommand(state, { type: 'cast_e', worldPos: { x: 1400, y: 700 } });
    applyCommand(state, { type: 'cast_r', worldPos: { x: 1300, y: 700 } });
    applyCommand(state, { type: 'blink', worldPos: { x: 900, y: 700 } });

    expect(state.player.qCooldown).toBeGreaterThan(0);
    expect(state.player.wCooldown).toBeGreaterThan(0);
    expect(state.player.eCooldown).toBeGreaterThan(0);
    expect(state.player.rCooldown).toBeGreaterThan(0);
    expect(state.player.blinkCooldown).toBeGreaterThan(0);

    // Enable while paused: cooldowns clear immediately without recording APM input.
    state.phase = 'paused';
    const inputsBefore = state.stats.inputTimestamps.length;
    applyCommand(state, { type: 'set_zero_cooldowns', enabled: true });

    expect(state.zeroCooldowns).toBe(true);
    expect(state.stats.inputTimestamps.length).toBe(inputsBefore);
    expect(state.player.qCooldown).toBe(0);
    expect(state.player.wCooldown).toBe(0);
    expect(state.player.eCooldown).toBe(0);
    expect(state.player.rCooldown).toBe(0);
    expect(state.player.blinkCooldown).toBe(0);

    // Unpause and cast Q twice back-to-back plus W, E, R, and Blink.
    state.phase = 'playing';
    const hooksBefore = state.stats.hooksFired; // 1 from the pre-pause cast
    applyCommand(state, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    applyCommand(state, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    expect(state.stats.hooksFired - hooksBefore).toBe(2);

    applyCommand(state, { type: 'cast_w' });
    applyCommand(state, { type: 'cast_e', worldPos: { x: 1400, y: 700 } });
    applyCommand(state, { type: 'cast_r', worldPos: { x: 1300, y: 700 } });
    applyCommand(state, { type: 'blink', worldPos: { x: 900, y: 700 } });

    expect(state.player.qCooldown).toBe(0);
    expect(state.player.wCooldown).toBe(0);
    expect(state.player.eCooldown).toBe(0);
    expect(state.player.rCooldown).toBe(0);
    expect(state.player.blinkCooldown).toBe(0);

    // Disable: Q is back to its 0.18s auto-attack cadence.
    applyCommand(state, { type: 'set_zero_cooldowns', enabled: false });
    expect(state.zeroCooldowns).toBe(false);
    applyCommand(state, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    expect(state.player.qCooldown).toBe(0.18);
  });
});

/* ========================================================================== *
 * W — Abyssal Surge
 * ========================================================================== */

describe('W Abyssal Surge', () => {
  it('boosts movement speed by +40% and decays smoothly back to 220 MS', () => {
    const state = makePractice(21);
    applyCommand(state, { type: 'cast_w' });

    expect(state.player.wCooldown).toBeCloseTo(8.5, 5);
    expect(state.player.wActiveTimer).toBeCloseTo(4.0, 5);
    const surgeEvents = drainEvents(state);
    expect(surgeEvents.some((e) => e.type === 'w_surge')).toBe(true);

    stepSimulation(state, TICK_DT);
    const earlySpeed = state.player.currentSpeed;
    expect(earlySpeed).toBeGreaterThan(305);
    expect(earlySpeed).toBeLessThanOrEqual(220 * 1.4);
    expect(earlySpeed).toBeCloseTo(
      220 * (1 + 0.4 * (state.player.wActiveTimer / state.player.wDuration)),
      5,
    );

    stepSimulation(state, 2.0);
    const midSpeed = state.player.currentSpeed;
    expect(midSpeed).toBeLessThan(earlySpeed);
    expect(midSpeed).toBeGreaterThan(220);

    stepSimulation(state, 2.2);
    expect(state.player.currentSpeed).toBeCloseTo(220, 3);
    expect(state.player.wActiveTimer).toBe(0);
  });

  it('breaks the surge early when casting Q, E, or R', () => {
    const qState = makePractice(22);
    applyCommand(qState, { type: 'cast_w' });
    stepSimulation(qState, TICK_DT);
    expect(qState.player.wActiveTimer).toBeGreaterThan(0);
    expect(qState.player.currentSpeed).toBeGreaterThan(220);
    applyCommand(qState, { type: 'q_press', worldPos: { x: 1300, y: 700 } });
    expect(qState.player.wActiveTimer).toBe(0);
    stepSimulation(qState, TICK_DT);
    expect(qState.player.wActiveTimer).toBe(0);
    expect(qState.player.currentSpeed).toBe(220);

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
 * E — Riptide Echo
 * ========================================================================== */

describe('E Riptide Echo', () => {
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

  it('1-shots a full-HP dummy inside the X hitbox, blinks to X center, grants reset window, and emits r_execute', () => {
    const state = makePractice(41);
    const start = { ...state.player.pos };
    const target = { x: start.x + 300, y: start.y };
    const dummy = spawnDummy(state, {
      pos: { ...target },
      hp: 900,
      strafeSpeed: 0,
    });
    expect(dummy.hp).toBe(900);
    expect(dummy.hp).toBeGreaterThan(dummy.executeThreshold);

    applyCommand(state, { type: 'cast_r', worldPos: target });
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
    expect(state.player.pos.x).toBeCloseTo(target.x, 5);
    expect(state.player.pos.y).toBeCloseTo(target.y, 5);
    expect(state.player.rResetTimer).toBeGreaterThan(0);
    expect(state.player.rResetCharges).toBe(1);
    expect(state.player.rCooldown).toBe(0);

    const executeEvents = drainEvents(state);
    expect(executeEvents.some((e) => e.type === 'r_execute')).toBe(true);
    expect(state.executeZones[0].executedCount).toBe(1);
  });

  it('misses a dummy placed outside the X hitbox without killing, blinking, or granting a reset', () => {
    const state = makePractice(42);
    const start = { ...state.player.pos };
    const target = { x: start.x + 300, y: start.y };
    const dummy = spawnDummy(state, {
      pos: { x: target.x, y: target.y + 120 },
      hp: 900,
      strafeSpeed: 0,
    });
    expect(dummy.hp).toBeGreaterThan(dummy.executeThreshold);

    applyCommand(state, { type: 'cast_r', worldPos: target });
    stepSimulation(state, TICK_DT);
    expect(state.player.rCooldown).toBeGreaterThan(0);
    stepSimulation(state, 0.45);

    expect(dummy.alive).toBe(true);
    expect(dummy.hp).toBe(900);
    expect(state.stats.executesLanded).toBe(0);
    expect(state.stats.executeChain).toBe(0);

    expect(state.player.pos).toEqual(start);
    expect(state.player.rResetTimer).toBe(0);
    expect(state.player.rResetCharges).toBe(0);
    expect(state.player.rCooldown).toBeGreaterThan(0);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'r_cast')).toBe(true);
    expect(events.some((e) => e.type === 'r_execute')).toBe(false);
    expect(events.some((e) => e.type === 'r_hit')).toBe(false);
  });
});

/* ========================================================================== *
 * F Blink, C Practice Reset, Determinism
 * ========================================================================== */

describe('F Blink & C Practice Cooldown Reset', () => {
  it('blinks up to range, spawns afterimages, grants brief invulnerability, and respects cooldown', () => {
    const state = makePractice(51);
    const start = { ...state.player.pos };

    applyCommand(state, { type: 'blink', worldPos: { x: start.x + 500, y: start.y } });

    expect(state.player.pos.x).toBeCloseTo(start.x + 250, 5);
    expect(state.player.pos.y).toBeCloseTo(start.y, 5);
    expect(state.player.blinkCooldown).toBeCloseTo(10, 5);
    expect(state.player.afterimages.length).toBeGreaterThan(0);
    expect(state.player.invulnTimer).toBeGreaterThan(0);

    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'blink')).toBe(true);

    // Second blink is blocked while on cooldown.
    const before = { ...state.player.pos };
    applyCommand(state, { type: 'blink', worldPos: { x: start.x - 500, y: start.y } });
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


/* ========================================================================== *
 * D-009 — Enemy aggro chase, contact pressure & fireballs
 * ========================================================================== */

describe('D-009 enemy aggro chase, contact pressure & fireballs', () => {
  it('chases the player within 680px when moving, while stationary dummies stay at homePos', () => {
    const state = makePractice(61);
    const playerPos = { ...state.player.pos };

    // Moving dummy 400px away (inside DUMMY_DETECT_RANGE = 680).
    const moving = spawnDummy(state, {
      pos: { x: playerPos.x + 400, y: playerPos.y },
      hp: 900,
      strafeSpeed: 0.8,
    });
    // Stationary dummy also 300px away (outside the moving dummy's lane).
    const stationary = spawnDummy(state, {
      pos: { x: playerPos.x, y: playerPos.y + 300 },
      hp: 900,
      strafeSpeed: 0,
    });

    const movingStartDist = Math.hypot(
      moving.pos.x - playerPos.x,
      moving.pos.y - playerPos.y,
    );
    expect(movingStartDist).toBeCloseTo(400, 1);
    const stationaryHome = { ...stationary.homePos };

    stepSimulation(state, 0.5);

    const movingEndDist = Math.hypot(
      moving.pos.x - playerPos.x,
      moving.pos.y - playerPos.y,
    );
    expect(movingEndDist).toBeLessThan(movingStartDist - 20);

    expect(stationary.pos).toEqual(stationaryHome);
    expect(stationary.pos).toEqual({ x: playerPos.x, y: playerPos.y + 300 });
  });

  it('deals 1 contact hit and knocks a moving dummy away when incoming is enabled', () => {
    const state = makePractice(62);
    state.incomingEnabled = true;
    state.spawnTimer = 1e9;
    drainEvents(state);

    const playerPos = { ...state.player.pos };
    // Place the moving dummy overlapping the player (within 26 + 15 = 41px).
    const dummy = spawnDummy(state, {
      pos: { x: playerPos.x + 35, y: playerPos.y },
      hp: 900,
      strafeSpeed: 0.8,
    });
    const startDist = Math.hypot(dummy.pos.x - playerPos.x, dummy.pos.y - playerPos.y);
    expect(startDist).toBeLessThan(dummy.radius + state.player.radius);

    stepSimulation(state, TICK_DT);

    expect(state.player.hp).toBe(state.player.maxHp - 1);
    expect(state.stats.hitsTaken).toBe(1);
    const events = drainEvents(state);
    expect(events.some((e) => e.type === 'player_hit')).toBe(true);

    // Contact knocks the dummy ~90px away from the player.
    const endDist = Math.hypot(dummy.pos.x - playerPos.x, dummy.pos.y - playerPos.y);
    expect(endDist).toBeGreaterThan(startDist + 60);
    expect(dummy.pos.x).toBeGreaterThan(playerPos.x + 90);
    expect(dummy.pos.y).toBeCloseTo(playerPos.y, 1);
  });

  it('returns to patrol smoothly without teleporting after losing aggro', () => {
    const state = makePractice(64);
    state.incomingEnabled = true;
    state.spawnTimer = 1e9;
    const playerPos = { ...state.player.pos };

    const dummy = spawnDummy(state, {
      pos: { x: playerPos.x + 300, y: playerPos.y },
      hp: 900,
      strafeSpeed: 0.8,
    });
    const home = { ...dummy.homePos };

    // Chase toward the player, moving well away from homePos.
    stepSimulation(state, 1.0);
    const chasedDist = Math.hypot(dummy.pos.x - home.x, dummy.pos.y - home.y);
    expect(chasedDist).toBeGreaterThan(50);

    // Yank the player beyond DUMMY_DETECT_RANGE (680px) to drop aggro.
    state.player.pos.x = dummy.pos.x - 700;
    state.player.pos.y = dummy.pos.y;

    const before = { ...dummy.pos };
    stepSimulation(state, TICK_DT);
    const displacement = Math.hypot(dummy.pos.x - before.x, dummy.pos.y - before.y);

    // One tick of bounded patrol movement — never a snap back to homePos.
    expect(displacement).toBeLessThan(10);
  });

  it('spawnBolt spawns a bigger, slower, fiery orange-red fireball', () => {
    const state = makePractice(63);
    expect(state.difficulty).toBe('standard');
    expect(state.difficultyScale).toBe(1);

    const bolt = spawnBolt(state);
    expect(bolt.kind).toBe('bolt');
    expect(bolt.radius).toBe(19);
    expect(bolt.width).toBe(38);
    expect(bolt.color).toBe('#ff5a1f');
    expect(bolt.speed).toBeGreaterThanOrEqual(250);
    expect(bolt.speed).toBeLessThanOrEqual(350);
  });
});

/* ========================================================================== *
 * D-010 — far minion spawns & fog-of-war ambushers
 * ========================================================================== */

describe('D-010 far minion spawns & fog-of-war ambushers', () => {
  it('spawns initial dummies at least 460px from the player in hook-arena and combo-chain', () => {
    const modes = ['hook-arena', 'combo-chain'] as const;
    for (const mode of modes) {
      for (const seed of [1, 2, 3, 17, 42, 1337]) {
        const state = createGameState(mode, 'standard', seed);
        expect(state.dummies.length).toBeGreaterThan(0);
        for (const dummy of state.dummies) {
          const d = Math.hypot(
            dummy.pos.x - state.player.pos.x,
            dummy.pos.y - state.player.pos.y,
          );
          expect(d).toBeGreaterThanOrEqual(MIN_DUMMY_SPAWN_DIST);
        }
      }
    }
  });

  it('respawns a killed near-player dummy at least 460px away in both pos and homePos', () => {
    const state = makePractice(74);
    const playerPos = { ...state.player.pos };
    const dummy = spawnDummy(state, {
      pos: { x: playerPos.x + 80, y: playerPos.y },
      hp: 900,
      strafeSpeed: 0,
    });

    applyCommand(state, { type: 'q_press', worldPos: { ...dummy.pos } });
    for (let tick = 0; tick < 30 && dummy.alive; tick++) {
      stepSimulation(state, TICK_DT);
    }
    expect(dummy.alive).toBe(false);
    expect(dummy.respawnTimer).toBeGreaterThan(0);

    drainEvents(state);
    stepSimulation(state, 2.5);

    expect(dummy.alive).toBe(true);
    expect(state.player.pos).toEqual(playerPos);
    expect(
      Math.hypot(
        dummy.pos.x - state.player.pos.x,
        dummy.pos.y - state.player.pos.y,
      ),
    ).toBeGreaterThanOrEqual(MIN_DUMMY_SPAWN_DIST);
    expect(
      Math.hypot(
        dummy.homePos.x - state.player.pos.x,
        dummy.homePos.y - state.player.pos.y,
      ),
    ).toBeGreaterThanOrEqual(MIN_DUMMY_SPAWN_DIST);
  });

  it('runs the full dredger lifecycle: appears in fog, walks in, winds up, casts grab_arm, retreats, and despawns', () => {
    const state = makePractice(71);
    const ambusher = spawnAmbusher(state, 'dredger', 0);

    expect(ambusher.kind).toBe('dredger');
    expect(ambusher.phase).toBe('entering');
    expect(ambusher.fogAlpha).toBe(0);
    const appearEvents = drainEvents(state);
    expect(appearEvents.some((e) => e.type === 'ambusher_appear')).toBe(true);

    const phases = new Set([ambusher.phase]);
    let sawFogFadeIn = false;
    let reachedStopPos = false;
    let sawGrabCast = false;
    let sawGrabProjectile = false;

    for (let tick = 0; tick < 600 && state.ambushers.length > 0; tick++) {
      stepSimulation(state, TICK_DT);
      const events = drainEvents(state);
      if (events.some((e) => e.type === 'grab_cast')) sawGrabCast = true;
      if (state.projectiles.some((p) => p.kind === 'grab_arm')) {
        sawGrabProjectile = true;
      }
      const current = state.ambushers[0];
      if (!current) continue;
      phases.add(current.phase);
      if (current.phase === 'entering' && current.fogAlpha > 0) {
        sawFogFadeIn = true;
      }
      if (
        current.phase === 'windup' &&
        Math.hypot(
          current.pos.x - current.stopPos.x,
          current.pos.y - current.stopPos.y,
        ) < 1e-6
      ) {
        reachedStopPos = true;
      }
    }

    expect(sawFogFadeIn).toBe(true);
    expect(reachedStopPos).toBe(true);
    expect(phases.has('windup')).toBe(true);
    expect(phases.has('recover')).toBe(true);
    expect(phases.has('retreating')).toBe(true);
    expect(sawGrabCast).toBe(true);
    expect(sawGrabProjectile).toBe(true);
    expect(state.ambushers.length).toBe(0);
  });

  it('deals 1 hit, clears moveTarget, and pulls the player toward proj.origin when grab_arm hits', () => {
    const state = makePractice(72);
    const startPos = { ...state.player.pos };

    // Hold a move order while standing still so the hit must clear it.
    state.player.moveTarget = { x: startPos.x + 200, y: startPos.y };
    state.player.isStopped = true;

    spawnAmbusher(state, 'dredger', 0);
    drainEvents(state);

    let origin: { x: number; y: number } | null = null;
    let preHitPos = { ...startPos };
    let sawPlayerHit = false;

    for (let tick = 0; tick < 300 && state.stats.hitsTaken === 0; tick++) {
      const grab = state.projectiles.find((p) => p.kind === 'grab_arm');
      if (grab && !origin) origin = { ...grab.origin };
      preHitPos = { ...state.player.pos };
      stepSimulation(state, TICK_DT);
      const events = drainEvents(state);
      if (events.some((e) => e.type === 'player_hit')) sawPlayerHit = true;
    }

    expect(origin).not.toBeNull();
    expect(sawPlayerHit).toBe(true);
    expect(state.player.hp).toBe(state.player.maxHp - 1);
    expect(state.stats.hitsTaken).toBe(1);
    expect(state.player.moveTarget).toBeNull();

    const beforeDist = Math.hypot(
      preHitPos.x - origin!.x,
      preHitPos.y - origin!.y,
    );
    const afterDist = Math.hypot(
      state.player.pos.x - origin!.x,
      state.player.pos.y - origin!.y,
    );
    expect(afterDist).toBeLessThan(beforeDist - 1);
  });

  it('runs the full stalker lifecycle: emerges from fog, casts spear, retreats, and despawns', () => {
    const state = makePractice(73);
    const ambusher = spawnAmbusher(state, 'stalker', Math.PI);

    expect(ambusher.kind).toBe('stalker');
    expect(ambusher.phase).toBe('entering');
    expect(ambusher.fogAlpha).toBe(0);
    const appearEvents = drainEvents(state);
    expect(appearEvents.some((e) => e.type === 'ambusher_appear')).toBe(true);

    const phases = new Set([ambusher.phase]);
    let sawFogFadeIn = false;
    let sawSpearCast = false;
    let sawSpearProjectile = false;
    let spearSpeed: number | null = null;

    for (let tick = 0; tick < 600 && state.ambushers.length > 0; tick++) {
      stepSimulation(state, TICK_DT);
      const events = drainEvents(state);
      if (events.some((e) => e.type === 'spear_cast')) sawSpearCast = true;
      const spear = state.projectiles.find((p) => p.kind === 'spear');
      if (spear) {
        sawSpearProjectile = true;
        if (spearSpeed === null) spearSpeed = spear.speed;
      }
      const current = state.ambushers[0];
      if (!current) continue;
      phases.add(current.phase);
      if (current.phase === 'entering' && current.fogAlpha > 0) {
        sawFogFadeIn = true;
      }
    }

    expect(sawFogFadeIn).toBe(true);
    expect(phases.has('windup')).toBe(true);
    expect(phases.has('recover')).toBe(true);
    expect(phases.has('retreating')).toBe(true);
    expect(sawSpearCast).toBe(true);
    expect(sawSpearProjectile).toBe(true);
    expect(spearSpeed).not.toBeNull();
    expect(spearSpeed!).toBeGreaterThanOrEqual(330);
    expect(spearSpeed!).toBeLessThanOrEqual(490);
    expect(spearSpeed!).toBeLessThanOrEqual(430);
    expect(state.ambushers.length).toBe(0);
  });

  it('keeps ambusher spawns out in the fog when the player is in a corner and the requested angle points into the wall', () => {
    const state = makePractice(75);
    state.player.pos = { x: 60, y: 60 };
    const playerPos = { ...state.player.pos };

    const cases: Array<{ kind: 'dredger' | 'stalker'; angle: number }> = [
      { kind: 'dredger', angle: Math.PI },
      { kind: 'stalker', angle: -Math.PI / 2 },
    ];

    for (const { kind, angle } of cases) {
      const ambusher = spawnAmbusher(state, kind, angle);
      const spawnDist = dist(ambusher.spawnPos, playerPos);
      const stopDist = dist(ambusher.stopPos, playerPos);
      expect(spawnDist).toBeGreaterThanOrEqual(460);
      expect(stopDist).toBeGreaterThanOrEqual(230);
      expect(stopDist).toBeLessThan(spawnDist);
    }
  });
});

/* ========================================================================== *
 * D-011 — closer on-screen ambushers, slower stalker spear & +220 hook score
 * ========================================================================== */

describe('D-011 closer on-screen ambushers', () => {
  it('spawns center-arena dredger and stalker with stop positions 230–310px from the player', () => {
    const cases: Array<{ kind: 'dredger' | 'stalker'; angle: number }> = [
      { kind: 'dredger', angle: 0 },
      { kind: 'stalker', angle: Math.PI },
    ];

    for (const { kind, angle } of cases) {
      const state = makePractice(76);
      const playerPos = { ...state.player.pos };
      const ambusher = spawnAmbusher(state, kind, angle);
      const stopDist = dist(ambusher.stopPos, playerPos);
      expect(stopDist).toBeGreaterThanOrEqual(230);
      expect(stopDist).toBeLessThanOrEqual(310);
      expect(stopDist).toBeLessThan(dist(ambusher.spawnPos, playerPos));
    }
  });
});
