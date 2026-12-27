/**
 * The 10 progressive Qiyana drills (Pre-6 → Level 6+), Guided-mode ghost waypoints,
 * directional flick arrows, deterministic objective evaluation, rule-based diagnostics
 * and S+..FAIL grading.
 */

import { LANE_NX, LANE_NY, mulberry32, stToWorld, clamp } from './arena';
import type {
  AttemptAxes,
  AttemptReport,
  AttemptTracker,
  DiagnosticIssue,
  DrillDef,
  DrillPar,
  DrillStepDef,
  Element,
  FlickArrow,
  GhostWaypoint,
  Grade,
  SimState,
  TerrainType,
  Vec2,
} from './types';
import { findZoneById } from './arena';

function st(s: number, t: number): Vec2 {
  return stToWorld(s, t);
}

const TERRAIN_LABELS: Record<string, string> = {
  rock: 'Rock Wall',
  ice: 'River (Ice)',
  grass: 'Brush (Grass)',
};

function zoneLabel(zoneId: string | null | undefined, element: TerrainType | null | undefined): string {
  if (zoneId) {
    if (zoneId.startsWith('turret')) return 'Rock Turret';
    if (zoneId.startsWith('bush')) return 'Brush';
    if (zoneId.startsWith('river')) return 'River (Ice)';
    if (zoneId.startsWith('wall')) return 'Rock Wall';
  }
  return element ? TERRAIN_LABELS[element] ?? element : 'terrain';
}

function ghost(
  index: number,
  label: string,
  pos: Vec2,
  kind: GhostWaypoint['kind'],
  element?: Element,
  stepId?: string,
): GhostWaypoint {
  return { index, label, pos: { ...pos }, kind, element, stepId };
}

function arrow(from: Vec2, to: Vec2, element?: Element, label?: string, stepId?: string): FlickArrow {
  return { from: { ...from }, to: { ...to }, element, label, stepId };
}

function step(
  id: string,
  label: string,
  action: string,
  element?: Element,
  zoneId?: string,
  note?: string,
): DrillStepDef {
  return { id, label, action, element, zoneId, note };
}

/**
 * Deterministic Drill 1 prompt sequence: 3 Rock, 3 Ice, 3 Grass shuffled by seed.
 */
export function generateDrill1Sequence(seed: number): TerrainType[] {
  const seq: TerrainType[] = [
    'rock',
    'rock',
    'rock',
    'ice',
    'ice',
    'ice',
    'grass',
    'grass',
    'grass',
  ];
  const rng = mulberry32((seed >>> 0) || 1);
  for (let i = seq.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = seq[i]!;
    const b = seq[j]!;
    seq[i] = b;
    seq[j] = a;
  }
  return seq;
}

function buildDrill1(): DrillDef {
  const center = st(0, 0);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  const wallNW = findZoneById('wall_nw')?.center ?? st(-915, -665);
  const riverNW = findZoneById('river_nw')?.center ?? st(0, -1110);
  const bushSE = findZoneById('bush_se')?.center ?? st(0, 553);
  const grassNW = findZoneById('bush_nw')?.center ?? st(0, -553);

  const steps: DrillStepDef[] = [];
  for (let i = 0; i < 9; i += 1) {
    steps.push(step(`prompt_${i + 1}`, `Prompt ${i + 1}/9 — flick terrain + W`, 'W', undefined, undefined, 'Return to center reticle between prompts'));
  }

  return {
    id: 1,
    name: 'W Terrain Grab Accuracy',
    profile: 'pre6',
    bootsTier: 'tier1',
    description:
      'Nine consecutive terrain flicks (3 Rock, 3 Ice, 3 Grass). Return cursor to the center reticle between prompts, then flick onto the prompted terrain and press W. Zero rejects or wrong elements for S/S+.',
    qiyanaStart: center,
    startElement: 'none',
    startCursor: center,
    wCooldownOverride: 0.35,
    requiresKill: false,
    expectedCombo: ['W', 'W', 'W', 'W', 'W', 'W', 'W', 'W', 'W'],
    steps,
    ghostWaypoints: [
      ghost(0, 'Center reticle', center, 'reticle', undefined, 'prompt_1'),
      ghost(1, 'Rock Wall flick', wallNE, 'terrain', 'rock', 'prompt_1'),
      ghost(2, 'Center reticle', center, 'reticle', undefined, 'prompt_2'),
      ghost(3, 'River / Ice flick', riverNW, 'terrain', 'ice', 'prompt_2'),
      ghost(4, 'Center reticle', center, 'reticle', undefined, 'prompt_3'),
      ghost(5, 'Brush / Grass flick', bushSE, 'terrain', 'grass', 'prompt_3'),
      ghost(6, 'Rock Wall flick', wallNW, 'terrain', 'rock', 'prompt_3'),
      ghost(7, 'Brush / Grass flick', grassNW, 'terrain', 'grass', 'prompt_3'),
    ],
    flickArrows: [
      arrow(center, wallNE, 'rock', 'Flick Rock', 'prompt_1'),
      arrow(center, riverNW, 'ice', 'Flick Ice', 'prompt_2'),
      arrow(center, bushSE, 'grass', 'Flick Grass', 'prompt_3'),
    ],
    par: { sPlus: 6500, s: 8000, a: 10000, b: 13000 },
    flickPar: { sPlus: 160, s: 220, a: 300, b: 420 },
    reticle: { center, radius: 90 },
    timeoutMs: 30000,
  };
}

function buildDrill2(): DrillDef {
  const qStart = st(260, -240);
  const dummyPos = st(520, -240);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  return {
    id: 2,
    name: 'Q-W-Q Fast Trade Flick',
    profile: 'pre6',
    bootsTier: 'tier1',
    description:
      'Q1(Grass) hits dummy -> flick off-target onto Wall (Rock) and press W -> snap back to dummy and land Q2(Rock).',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 700, hp: 700, behavior: { type: 'stationary' } },
    startElement: 'grass',
    startCursor: dummyPos,
    requiresKill: false,
    expectedCombo: ['Q1', 'W', 'Q2'],
    steps: [
      step('q1', 'Q1 (Grass) hits dummy', 'Q', 'grass'),
      step('w', 'Flick to Wall (Rock) + W', 'W', 'rock', 'wall_ne'),
      step('q2', 'Snap back + Q2 (Rock) hits dummy', 'Q', 'rock'),
    ],
    ghostWaypoints: [
      ghost(0, 'Aim Q1 at dummy', dummyPos, 'target', undefined, 'q1'),
      ghost(1, 'Flick to Rock Wall + W', wallNE, 'terrain', 'rock', 'w'),
      ghost(2, 'Snap back to dummy + Q2', dummyPos, 'target', undefined, 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, wallNE, 'rock', 'Dummy → Rock Wall', 'w'),
      arrow(wallNE, dummyPos, 'rock', 'Rock Wall → Dummy', 'q2'),
    ],
    par: { sPlus: 520, s: 680, a: 900, b: 1250 },
    timeoutMs: 12000,
  };
}

function buildDrill3(): DrillDef {
  const qStart = st(-120, -80);
  const dummyPos = st(280, -120);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  return {
    id: 3,
    name: 'E-Q Auto-Aim Buffer',
    profile: 'pre6',
    bootsTier: 'tier1',
    description:
      'E onto a strafing dummy, press Q during the E dash to trigger the E-Q auto-aim buffer and root the moving dummy. Start moving cursor toward Wall before E finishes.',
    qiyanaStart: qStart,
    dummy: {
      pos: dummyPos,
      maxHp: 800,
      hp: 800,
      behavior: { type: 'strafe', speed: 340, dir: { x: LANE_NX, y: LANE_NY }, bounds: 280 },
    },
    startElement: 'ice',
    startCursor: dummyPos,
    requiresKill: false,
    requiresBufferedQ: true,
    expectedCombo: ['E', 'Q (buffered)'],
    steps: [
      step('e', 'E onto strafing dummy', 'E'),
      step('q', 'Press Q during E dash (E-Q buffer, auto-aim)', 'Q', 'ice'),
      step('flick', 'Pre-flick cursor toward Rock Wall before E ends', 'FLICK', 'rock'),
    ],
    ghostWaypoints: [
      ghost(0, 'Hover dummy + E', dummyPos, 'target', undefined, 'e'),
      ghost(1, 'Press Q mid-E dash (auto-aim)', dummyPos, 'target', 'ice', 'q'),
      ghost(2, 'Pre-flick toward Wall', wallNE, 'terrain', 'rock', 'flick'),
    ],
    flickArrows: [
      arrow(dummyPos, dummyPos, 'ice', 'Q during E (auto-aim)', 'q'),
      arrow(dummyPos, wallNE, 'rock', 'Pre-flick to Wall', 'flick'),
    ],
    par: { sPlus: 420, s: 520, a: 650, b: 850 },
    timeoutMs: 10000,
  };
}

function buildDrill4(): DrillDef {
  const qStart = st(140, -220);
  const dummyPos = st(540, -250);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  return {
    id: 4,
    name: 'E-Q-W-Q Pre-6 Kill',
    profile: 'pre6',
    bootsTier: 'tier1',
    description:
      'E -> buffered Q1(Ice) drops the dummy below 50% -> flick to Wall (Rock) + W -> snap back + Q2(Rock) executes for the lethal kill.',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 760, hp: 425, behavior: { type: 'stationary' } },
    startElement: 'ice',
    startCursor: dummyPos,
    requiresKill: true,
    requiresBufferedQ: true,
    requiresRockExecute: true,
    requiresPassiveReset: true,
    expectedCombo: ['E', 'Q1', 'W', 'Q2'],
    steps: [
      step('e', 'E onto dummy', 'E'),
      step('q1', 'Buffer Q1(Ice) during E dash', 'Q', 'ice'),
      step('w', 'Flick to Wall (Rock) + W', 'W', 'rock', 'wall_ne'),
      step('q2', 'Snap back + Q2(Rock <50%) execute for kill', 'Q', 'rock', 'wall_ne'),
    ],
    ghostWaypoints: [
      ghost(0, 'Hover dummy + E', dummyPos, 'target', undefined, 'e'),
      ghost(1, 'Press Q during E (Ice auto-aim)', dummyPos, 'target', 'ice', 'q1'),
      ghost(2, 'Flick to Rock Wall + W', wallNE, 'terrain', 'rock', 'w'),
      ghost(3, 'Snap back + Q2 (Rock execute)', dummyPos, 'target', 'rock', 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, wallNE, 'rock', 'Dummy → Rock Wall', 'w'),
      arrow(wallNE, dummyPos, 'rock', 'Rock Wall → Dummy (Q2)', 'q2'),
    ],
    par: { sPlus: 820, s: 1000, a: 1280, b: 1650 },
    timeoutMs: 12000,
  };
}

function buildDrill5(): DrillDef {
  const qStart = st(140, -220);
  const dummyPos = st(550, -250);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  return {
    id: 5,
    name: 'E-AA-Q-W-Q Auto-Weave',
    profile: 'pre6',
    bootsTier: 'tier1',
    description:
      'E -> wait for the auto-attack to land (do NOT buffer Q!) -> cancel AA recovery with Q1(Ice) -> W(Rock) -> Q2(Rock) executes for the kill.',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 920, hp: 520, behavior: { type: 'stationary' } },
    startElement: 'ice',
    startCursor: dummyPos,
    requiresKill: true,
    forbidsBufferedQ: true,
    requiresRockExecute: true,
    requiresPassiveReset: true,
    expectedCombo: ['E', 'AA', 'Q1', 'W', 'Q2'],
    steps: [
      step('e', 'E onto dummy', 'E'),
      step('aa', 'Let full AA land (0 canceled AAs)', 'AA'),
      step('q1', 'Cancel AA backswing with Q1(Ice)', 'Q', 'ice'),
      step('w', 'Flick to Wall (Rock) + W', 'W', 'rock', 'wall_ne'),
      step('q2', 'Snap back + Q2(Rock) execute for kill', 'Q', 'rock', 'wall_ne'),
    ],
    ghostWaypoints: [
      ghost(0, 'Hover dummy + E', dummyPos, 'target', undefined, 'e'),
      ghost(1, 'Wait for AA damage frame', dummyPos, 'target', undefined, 'aa'),
      ghost(2, 'Q1 (Ice) cancels AA recovery', dummyPos, 'target', 'ice', 'q1'),
      ghost(3, 'Flick to Rock Wall + W', wallNE, 'terrain', 'rock', 'w'),
      ghost(4, 'Snap back + Q2 (Rock execute)', dummyPos, 'target', 'rock', 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, wallNE, 'rock', 'Dummy → Rock Wall', 'w'),
      arrow(wallNE, dummyPos, 'rock', 'Rock Wall → Dummy (Q2)', 'q2'),
    ],
    par: { sPlus: 1200, s: 1450, a: 1800, b: 2250 },
    timeoutMs: 12000,
  };
}

function buildDrill6(): DrillDef {
  const qStart = st(-120, -240);
  const dummyPos = st(180, -240);
  // Exact wall_nw near corner -> 149° backwards kite angle from the +s chase axis.
  const wallNW = st(-520, -480);
  return {
    id: 6,
    name: 'W-Backwards + Q-Forward Kite Flick',
    profile: 'pre6',
    bootsTier: 'tier1',
    description:
      'Q1(Grass) hits the chaser -> flick cursor behind/away (>=115° from dummy) onto wall_nw/bush_nw and W dash away -> snap 180° forward onto the chaser and hit Q2.',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 700, hp: 700, behavior: { type: 'chase', speed: 355, stopDistance: 90 } },
    startElement: 'grass',
    startCursor: dummyPos,
    requiresKill: false,
    minBackwardsWAngleDeg: 115,
    expectedCombo: ['Q1', 'W (backwards)', 'Q2 (forward)'],
    steps: [
      step('q1', 'Q1 (Grass) hits chasing dummy', 'Q', 'grass'),
      step('w', 'Flick backwards (>=115°) to wall_nw/bush_nw + W', 'W', 'rock', 'wall_nw'),
      step('q2', 'Snap forward + Q2 hits chaser', 'Q'),
    ],
    ghostWaypoints: [
      ghost(0, 'Aim Q1 forward at chaser', dummyPos, 'target', undefined, 'q1'),
      ghost(1, 'Flick backwards to wall_nw/bush_nw + W', wallNW, 'terrain', 'rock', 'w'),
      ghost(2, 'Snap 180° forward + Q2', dummyPos, 'target', undefined, 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, wallNW, 'rock', 'Forward → Backwards Wall', 'w'),
      arrow(wallNW, dummyPos, 'rock', 'Back → Forward Chaser', 'q2'),
    ],
    par: { sPlus: 650, s: 850, a: 1100, b: 1500 },
    timeoutMs: 12000,
  };
}

function buildDrill7(): DrillDef {
  const qStart = st(280, -220);
  const dummyPos = st(700, -340);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  return {
    id: 7,
    name: 'E-Q(Ice)-R-W-Q Level 6 One-Shot',
    profile: 'lv6',
    bootsTier: 'tier2',
    description:
      'E -> buffered Q1(Ice) roots dummy -> R aimed into wall_ne detonates for stun + damage -> W(Rock) -> Q2(Rock) executes for the 100-0 lethal.',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 920, hp: 920, behavior: { type: 'stationary' } },
    startElement: 'ice',
    startCursor: dummyPos,
    requiresKill: true,
    requiresBufferedQ: true,
    requiresRDetonation: true,
    requiresRockExecute: true,
    requiresPassiveReset: true,
    expectedCombo: ['E', 'Q1', 'R', 'W', 'Q2'],
    steps: [
      step('e', 'E onto dummy', 'E'),
      step('q1', 'Buffer Q1(Ice) during E dash (root)', 'Q', 'ice'),
      step('r', 'Aim R into wall_ne (Wall detonation + stun)', 'R', 'rock', 'wall_ne'),
      step('w', 'Flick to Wall (Rock) + W', 'W', 'rock', 'wall_ne'),
      step('q2', 'Snap back + Q2(Rock execute) for 100-0 kill', 'Q', 'rock'),
    ],
    ghostWaypoints: [
      ghost(0, 'Hover dummy + E', dummyPos, 'target', undefined, 'e'),
      ghost(1, 'Buffer Q1(Ice) during E', dummyPos, 'target', 'ice', 'q1'),
      ghost(2, 'Aim R into wall_ne', wallNE, 'terrain', 'rock', 'r'),
      ghost(3, 'W(Rock) off wall', wallNE, 'terrain', 'rock', 'w'),
      ghost(4, 'Snap back + Q2 (Rock execute)', dummyPos, 'target', 'rock', 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, wallNE, 'rock', 'R into wall_ne', 'r'),
      arrow(wallNE, dummyPos, 'rock', 'Wall → Dummy (Q2)', 'q2'),
    ],
    par: { sPlus: 1250, s: 1550, a: 1950, b: 2500 },
    timeoutMs: 14000,
  };
}

function buildDrill8(): DrillDef {
  const qStart = st(-60, -210);
  const dummyPos = st(760, -340);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  return {
    id: 8,
    name: 'Flash-E-Q(Ice)-R-AA-W-Q Full-HP Delete',
    profile: 'lv6',
    bootsTier: 'tier2',
    description:
      'Flash into E range -> E -> buffered Q1(Ice) -> R into wall_ne -> weave AA during R stun -> W(Rock) -> Q2(Rock) executes for the full-HP delete.',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 1080, hp: 1080, behavior: { type: 'stationary' } },
    startElement: 'ice',
    startCursor: dummyPos,
    requiresKill: true,
    requiresBufferedQ: true,
    requiresRDetonation: true,
    requiresRockExecute: true,
    requiresPassiveReset: true,
    expectedCombo: ['Flash', 'E', 'Q1', 'R', 'AA', 'W', 'Q2'],
    steps: [
      step('f', 'Flash into E range (<=650u)', 'F'),
      step('e', 'E onto dummy', 'E'),
      step('q1', 'Buffer Q1(Ice) during E dash', 'Q', 'ice'),
      step('r', 'Aim R into wall_ne (Wall detonation + stun)', 'R', 'rock', 'wall_ne'),
      step('aa', 'Weave full AA during R stun (0 canceled AAs)', 'AA'),
      step('w', 'W(Rock) to reset Royal Privilege', 'W', 'rock'),
      step('q2', 'Q2(Rock execute) for lethal', 'Q', 'rock'),
    ],
    ghostWaypoints: [
      ghost(0, 'Flash toward dummy', dummyPos, 'flash', undefined, 'f'),
      ghost(1, 'E onto dummy', dummyPos, 'target', undefined, 'e'),
      ghost(2, 'Buffer Q1(Ice)', dummyPos, 'target', 'ice', 'q1'),
      ghost(3, 'R into wall_ne', wallNE, 'terrain', 'rock', 'r'),
      ghost(4, 'AA during R stun', dummyPos, 'target', undefined, 'aa'),
      ghost(5, 'W(Rock) reset passive', wallNE, 'terrain', 'rock', 'w'),
      ghost(6, 'Q2(Rock execute)', dummyPos, 'target', 'rock', 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, dummyPos, undefined, 'Flash → E', 'f'),
      arrow(dummyPos, wallNE, 'rock', 'R into wall_ne', 'r'),
      arrow(wallNE, dummyPos, 'rock', 'W → Q2', 'q2'),
    ],
    par: { sPlus: 1650, s: 2000, a: 2450, b: 3100 },
    timeoutMs: 15000,
  };
}

function buildDrill9(): DrillDef {
  const qStart = st(210, -410);
  const dummyPos = st(440, -640);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  const riverNW = findZoneById('river_nw')?.center ?? st(0, -1110);
  const flashDest = st(330, -520);
  return {
    id: 9,
    name: 'R-Flash / Wall-R River Ambush',
    profile: 'lv6',
    bootsTier: 'tier2',
    description:
      'Start R windup aimed toward wall_ne -> Flash inside the 250 ms R windup to slide the shockwave origin around the angle lock -> Wall/River detonation stuns dummy -> W(Rock) -> Q(Rock) executes for lethal.',
    qiyanaStart: qStart,
    dummy: {
      pos: dummyPos,
      maxHp: 1100,
      hp: 640,
      behavior: {
        type: 'patrol',
        speed: 110,
        points: [st(440, -640), st(440, -660)],
      },
    },
    startElement: 'grass',
    startCursor: wallNE,
    requiresKill: true,
    requiresRDetonation: true,
    requiresRFlash: true,
    requiresRockExecute: true,
    requiresPassiveReset: true,
    expectedCombo: ['R', 'Flash (in windup)', 'W', 'Q'],
    steps: [
      step('r', 'Start R aimed toward wall_ne', 'R', 'rock'),
      step('f', 'Flash inside 250 ms R windup (R-Flash)', 'F'),
      step('w', 'Wall/River detonation stuns -> W(Rock)', 'W', 'rock'),
      step('q', 'Q(Rock) executes for lethal', 'Q', 'rock'),
    ],
    ghostWaypoints: [
      ghost(0, 'Aim R toward wall_ne', wallNE, 'terrain', 'rock', 'r'),
      ghost(1, 'Flash inside R windup to slide origin', flashDest, 'flash', undefined, 'f'),
      ghost(2, 'Wall/River detonates along aim lock', riverNW, 'terrain', 'ice', 'w'),
      ghost(3, 'W(Rock) + Q(Rock execute)', dummyPos, 'target', 'rock', 'q'),
    ],
    flickArrows: [
      arrow(wallNE, flashDest, undefined, 'R → Flash', 'f'),
      arrow(flashDest, dummyPos, 'rock', 'Angle-locked shockwave', 'w'),
    ],
    par: { sPlus: 1150, s: 1450, a: 1850, b: 2400 },
    timeoutMs: 15000,
  };
}

function buildDrill10(): DrillDef {
  const qStart = st(300, -230);
  const dummyPos = st(720, -340);
  const wallNE = findZoneById('wall_ne')?.center ?? st(915, -665);
  const wRockPoint = st(820, -495);
  return {
    id: 10,
    name: 'Full E-R-Ignite-AA-Hydra-Q-W-AA-Q Burst',
    profile: 'lv6',
    bootsTier: 'tier2',
    description:
      'Capstone: E -> R(Wall detonation) -> D(Ignite) -> AA1 -> 1(Profane Hydra <50% cancel) -> Q1(Ice) -> W(Rock) -> AA2 (Royal Privilege reset) -> Q2(Rock execute) for the full lethal burst.',
    qiyanaStart: qStart,
    dummy: { pos: dummyPos, maxHp: 1520, hp: 1520, behavior: { type: 'stationary' } },
    startElement: 'ice',
    startCursor: dummyPos,
    requiresKill: true,
    forbidsBufferedQ: true,
    requiresRDetonation: true,
    requiresRockExecute: true,
    requiresPassiveReset: true,
    expectedCombo: ['E', 'R', 'D', 'AA', '1', 'Q1', 'W', 'AA', 'Q2'],
    steps: [
      step('e', 'E onto dummy', 'E'),
      step('r', 'R into wall_ne (Wall detonation)', 'R', 'rock', 'wall_ne'),
      step('d', 'D (Ignite, accepted mid-E through AA1)', 'D'),
      step('aa1', 'AA1 lands', 'AA'),
      step('hydra', '1 (Profane Hydra <50% cancels AA recovery)', '1'),
      step('q1', 'Q1(Ice)', 'Q', 'ice'),
      step('w', 'W(Rock) reset Royal Privilege', 'W', 'rock', 'wall_ne'),
      step('aa2', 'AA2 lands (Royal Privilege reset)', 'AA'),
      step('q2', 'Q2(Rock execute) full lethal burst', 'Q', 'rock'),
    ],
    ghostWaypoints: [
      ghost(0, 'Hover dummy + E', dummyPos, 'target', undefined, 'e'),
      ghost(1, 'Aim R into wall_ne', wallNE, 'terrain', 'rock', 'r'),
      ghost(2, 'D (Ignite) + AA1 + 1 (Hydra)', dummyPos, 'target', undefined, 'd'),
      ghost(3, 'Q1(Ice)', dummyPos, 'target', 'ice', 'q1'),
      ghost(4, 'W(Rock) reset passive', wRockPoint, 'terrain', 'rock', 'w'),
      ghost(5, 'AA2 + Q2(Rock execute)', dummyPos, 'target', 'rock', 'q2'),
    ],
    flickArrows: [
      arrow(dummyPos, wallNE, 'rock', 'E → R into wall_ne', 'r'),
      arrow(wRockPoint, dummyPos, 'rock', 'W → AA2 → Q2', 'q2'),
    ],
    par: { sPlus: 2200, s: 2650, a: 3200, b: 4000 },
    timeoutMs: 18000,
  };
}

export const DRILLS: DrillDef[] = [
  buildDrill1(),
  buildDrill2(),
  buildDrill3(),
  buildDrill4(),
  buildDrill5(),
  buildDrill6(),
  buildDrill7(),
  buildDrill8(),
  buildDrill9(),
  buildDrill10(),
];

export const DRILL_COUNT = DRILLS.length;

export function getDrillById(id: number): DrillDef | null {
  return DRILLS.find((d) => d.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// Objective evaluation
// ---------------------------------------------------------------------------

export interface DrillEvaluation {
  complete: boolean;
  failed: boolean;
  failReason?: string;
}

function qHitIndex(tracker: AttemptTracker, element: Element): number {
  return tracker.qHits.findIndex((h) => h.element === element);
}

function hasIceRoot(state: SimState): boolean {
  return state.events.some((e) => e.type === 'ICE_ROOT');
}

export function evaluateDrillObjective(
  drill: DrillDef | null,
  state: SimState,
  tracker: AttemptTracker,
): DrillEvaluation {
  if (!drill) return { complete: false, failed: false };
  const timeout = state.timeMs > drill.timeoutMs;
  const failTime: DrillEvaluation = timeout
    ? { complete: false, failed: true, failReason: 'TIMEOUT' }
    : { complete: false, failed: false };

  switch (drill.id) {
    case 1: {
      const complete = state.prompt
        ? state.prompt.index >= state.prompt.total
        : tracker.promptFlicksMs.length >= 9;
      return complete ? { complete: true, failed: false } : failTime;
    }
    case 2: {
      const iGrass = qHitIndex(tracker, 'grass');
      const iRock = qHitIndex(tracker, 'rock');
      const complete = iGrass >= 0 && iRock > iGrass && tracker.wToRockInDrill;
      return complete ? { complete: true, failed: false } : failTime;
    }
    case 3: {
      const autoHit = tracker.qHits.some((h) => h.autoAimed && h.element === 'ice');
      const complete = tracker.eCasts >= 1 && autoHit && hasIceRoot(state);
      return complete ? { complete: true, failed: false } : failTime;
    }
    case 4:
    case 5:
    case 7:
    case 8:
    case 10: {
      if (tracker.dummyKilled) return { complete: true, failed: false };
      return failTime;
    }
    case 6: {
      const complete =
        tracker.qHits.length >= 2 &&
        tracker.wValid >= 1 &&
        tracker.defenseAngleDeg !== null &&
        tracker.defenseAngleDeg >= (drill.minBackwardsWAngleDeg ?? 115);
      return complete ? { complete: true, failed: false } : failTime;
    }
    case 9: {
      if (tracker.dummyKilled && tracker.rFlashExecuted) return { complete: true, failed: false };
      return failTime;
    }
    default:
      return failTime;
  }
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export function createDiagnostics(
  drill: DrillDef,
  state: SimState,
  tracker: AttemptTracker,
): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];

  for (const rej of tracker.wRejections) {
    if (rej.reason === 'NO_TERRAIN_UNDER_CURSOR') {
      const label = zoneLabel(rej.nearestZoneId, rej.nearestTerrain);
      issues.push({
        code: 'W_MISSED_FLOOR',
        message: `W missed ${label} by ${Math.round(rej.missDistanceU)}u — cursor landed on neutral lane floor.`,
        timeMs: rej.timeMs,
        severity: 'error',
        data: { ...rej },
      });
    } else {
      issues.push({
        code: 'W_OUT_OF_RANGE',
        message: `W targeted terrain ${Math.round(rej.distanceU ?? 0)}u away (max grab range is 1100u).`,
        timeMs: rej.timeMs,
        severity: 'error',
        data: { ...rej },
      });
    }
  }

  if (drill.id === 1 && tracker.promptWrongElements > 0) {
    const wrongEvents = state.events.filter((e) => e.type === 'W_GRABBED' && e.data?.wrongPromptElement === true);
    if (wrongEvents.length > 0) {
      for (const ev of wrongEvents) {
        issues.push({
          code: 'W_WRONG_ELEMENT',
          message: `W grabbed ${TERRAIN_LABELS[String(ev.data?.element ?? '')] ?? String(ev.data?.element ?? '')} instead of the prompted ${TERRAIN_LABELS[String(ev.data?.promptedElement ?? '')] ?? 'terrain'}.`,
          timeMs: ev.timeMs,
          severity: 'error',
          data: { ...ev.data },
        });
      }
    } else {
      issues.push({
        code: 'W_WRONG_ELEMENT',
        message: `W grabbed the wrong element ${tracker.promptWrongElements} time(s) — match the prompted terrain before pressing W.`,
        timeMs: 0,
        severity: 'error',
        data: { count: tracker.promptWrongElements },
      });
    }
  } else if (drill.requiresRockExecute && tracker.wValid > 0 && !tracker.wToRockInDrill) {
    issues.push({
      code: 'W_WRONG_ELEMENT',
      message: 'W did not grab Rock — flick onto a Rock Wall to trigger the Rock Q execute.',
      timeMs: tracker.grabs[tracker.grabs.length - 1]?.timeMs ?? 0,
      severity: 'error',
    });
  }

  // Q misses (cursor not on target when Q fires).
  for (const miss of tracker.qMisses) {
    const missDist = Number.isFinite(miss.minDistanceToDummy) ? Math.round(miss.minDistanceToDummy) : 0;
    issues.push({
      code: 'Q2_EARLY_CURSOR',
      message: `Q${miss.phase === 2 ? '2' : '1'} (${miss.element}) missed dummy by ${missDist}u — cursor was still returning from terrain.`,
      timeMs: miss.timeMs,
      severity: 'error',
      data: { ...miss },
    });
  }

  if (drill.requiresBufferedQ && tracker.eCasts > 0) {
    const gotAutoAimedHit = tracker.qHits.some((h) => h.autoAimed);
    const hasNonAutoQ = tracker.qMisses.some((m) => !m.autoAimed) || tracker.qHits.some((h) => !h.autoAimed);
    if (!gotAutoAimedHit && (tracker.qCasts > 0 || hasNonAutoQ)) {
      const miss = tracker.qMisses.find((m) => !m.autoAimed);
      const hit = tracker.qHits.find((h) => !h.autoAimed);
      const timeMs = miss?.timeMs ?? hit?.timeMs ?? 0;
      issues.push({
        code: 'EQ_BUFFER_MISSED',
        message: 'Pressed Q after E ended — lost the E-Q auto-aim buffer (press Q mid-E dash!).',
        timeMs,
        severity: 'error',
        data: { qCasts: tracker.qCasts, eCasts: tracker.eCasts },
      });
    }
  }

  if (drill.forbidsBufferedQ && tracker.eqBufferSetCount > 0) {
    const ev = state.events.find((e) => e.type === 'EQ_BUFFER_SET');
    issues.push({
      code: 'EQ_ACCIDENTAL_BUFFER',
      message: 'Buffered Q during E — skipped the required AA/R window; let E finish before pressing Q.',
      timeMs: ev?.timeMs ?? 0,
      severity: 'error',
      data: { count: tracker.eqBufferSetCount },
    });
  }

  const earlyAaEvents = state.events.filter((e) => e.type === 'AA_CANCELED_EARLY');
  for (const ev of earlyAaEvents) {
    const remaining = Math.round(Number(ev.data?.remainingMs ?? 0));
    issues.push({
      code: 'AA_CANCELED_EARLY',
      message: `Canceled AA ${remaining}ms before damage frame — wait for the hit before canceling.`,
      timeMs: ev.timeMs,
      severity: 'error',
      data: { ...ev.data },
    });
  }
  if (tracker.aaCanceledEarlyCount > 0 && earlyAaEvents.length === 0) {
    issues.push({
      code: 'AA_CANCELED_EARLY',
      message: `Canceled AA early ${tracker.aaCanceledEarlyCount} time(s) — wait for the damage frame.`,
      timeMs: 0,
      severity: 'error',
    });
  }

  const noTerrainEvents = state.events.filter((e) => e.type === 'R_NO_TERRAIN_HIT');
  for (const ev of noTerrainEvents) {
    issues.push({
      code: 'R_NO_TERRAIN_HIT',
      message: 'R shockwave missed all terrain — 0 damage & no stun; aim into NE Wall or River.',
      timeMs: ev.timeMs,
      severity: 'error',
      data: { ...ev.data },
    });
  }
  if (tracker.rNoTerrainHits > 0 && noTerrainEvents.length === 0) {
    issues.push({
      code: 'R_NO_TERRAIN_HIT',
      message: `R shockwave missed all terrain ${tracker.rNoTerrainHits} time(s) — aim into Wall, River or Brush.`,
      timeMs: 0,
      severity: 'error',
    });
  }

  for (const ev of state.events.filter((e) => e.type === 'R_FLASH_LATE')) {
    const lateMs = Math.round(Number(ev.data?.lateMs ?? 0));
    issues.push({
      code: 'R_FLASH_LATE',
      message: `R-Flash missed window by ${lateMs}ms — press F within 250ms of starting R.`,
      timeMs: ev.timeMs,
      severity: 'error',
      data: { ...ev.data },
    });
  }

  if (drill.requiresRockExecute && tracker.rockNoExecute.length > 0) {
    for (const entry of tracker.rockNoExecute) {
      const pct = Math.round(entry.hpPct * 100);
      issues.push({
        code: 'ROCK_NO_EXECUTE',
        message: `Rock Q hit at ${pct}% HP — deal more damage first to trigger the <50% execute bonus.`,
        timeMs: entry.timeMs,
        severity: 'error',
        data: { hpPct: entry.hpPct },
      });
    }
  }

  for (const ev of state.events.filter((e) => e.type === 'NO_PASSIVE_RESET')) {
    issues.push({
      code: 'NO_PASSIVE_RESET',
      message: `Grabbed ${String(ev.data?.element ?? 'the same')} again — swap to a different element with W to reset Royal Privilege.`,
      timeMs: ev.timeMs,
      severity: 'warning',
      data: { ...ev.data },
    });
  }

  return issues;
}

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------

function checkSequenceComplete(
  drill: DrillDef,
  state: SimState,
  tracker: AttemptTracker,
): boolean {
  switch (drill.id) {
    case 1:
      return state.prompt ? state.prompt.index >= state.prompt.total : tracker.promptFlicksMs.length >= 9;
    case 2: {
      const i1 = qHitIndex(tracker, 'grass');
      const i2 = qHitIndex(tracker, 'rock');
      return i1 >= 0 && i2 > i1 && tracker.wToRockInDrill;
    }
    case 3:
      return tracker.eCasts >= 1 && tracker.qHits.some((h) => h.autoAimed && h.element === 'ice') && hasIceRoot(state);
    case 4: {
      const iIce = qHitIndex(tracker, 'ice');
      const iRock = qHitIndex(tracker, 'rock');
      return (
        tracker.dummyKilled &&
        tracker.eCasts >= 1 &&
        iIce >= 0 &&
        iRock > iIce &&
        tracker.wToRockInDrill &&
        tracker.rockExecuteInDrill
      );
    }
    case 5: {
      const iIce = qHitIndex(tracker, 'ice');
      const iRock = qHitIndex(tracker, 'rock');
      return (
        tracker.dummyKilled &&
        tracker.eCasts >= 1 &&
        tracker.aaHitCount >= 1 &&
        iIce >= 0 &&
        iRock > iIce &&
        tracker.wToRockInDrill &&
        tracker.rockExecuteInDrill
      );
    }
    case 6:
      return (
        tracker.qHits.length >= 2 &&
        tracker.wValid >= 1 &&
        tracker.defenseAngleDeg !== null &&
        tracker.defenseAngleDeg >= (drill.minBackwardsWAngleDeg ?? 115)
      );
    case 7: {
      const iIce = qHitIndex(tracker, 'ice');
      const iRock = qHitIndex(tracker, 'rock');
      return (
        tracker.dummyKilled &&
        tracker.eCasts >= 1 &&
        tracker.rDetonationHit &&
        iIce >= 0 &&
        iRock > iIce &&
        tracker.wToRockInDrill &&
        tracker.rockExecuteInDrill
      );
    }
    case 8: {
      const iIce = qHitIndex(tracker, 'ice');
      const iRock = qHitIndex(tracker, 'rock');
      return (
        tracker.dummyKilled &&
        tracker.flashes.length >= 1 &&
        tracker.eCasts >= 1 &&
        tracker.rDetonationHit &&
        tracker.aaHitCount >= 1 &&
        iIce >= 0 &&
        iRock > iIce &&
        tracker.wToRockInDrill &&
        tracker.rockExecuteInDrill
      );
    }
    case 9:
      return (
        tracker.dummyKilled &&
        tracker.rFlashExecuted &&
        tracker.rDetonationHit &&
        tracker.wToRockInDrill &&
        tracker.qHits.some((h) => h.element === 'rock' && h.execute)
      );
    case 10: {
      const iIce = qHitIndex(tracker, 'ice');
      const iRock = qHitIndex(tracker, 'rock');
      return (
        tracker.dummyKilled &&
        tracker.eCasts >= 1 &&
        tracker.rDetonationHit &&
        tracker.igniteCastAtMs !== null &&
        tracker.hydraCasts.length >= 1 &&
        tracker.aaHitCount >= 2 &&
        iIce >= 0 &&
        iRock > iIce &&
        tracker.wToRockInDrill &&
        tracker.rockExecuteInDrill
      );
    }
    default:
      return false;
  }
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function tierFromValue(valueMs: number, par: DrillPar): number {
  if (valueMs <= par.sPlus) return 4;
  if (valueMs <= par.s) return 3;
  if (valueMs <= par.a) return 2;
  if (valueMs <= par.b) return 1;
  return 0;
}

function gradeFromTier(tier: number): Grade {
  switch (tier) {
    case 4:
      return 'S+';
    case 3:
      return 'S';
    case 2:
      return 'A';
    case 1:
      return 'B';
    default:
      return 'C';
  }
}

export function buildAttemptReport(
  drill: DrillDef,
  state: SimState,
  tracker: AttemptTracker,
): AttemptReport {
  const diagnostics = createDiagnostics(drill, state, tracker);
  const avgPromptFlick = average(tracker.promptFlicksMs);
  const flick = tracker.flick;

  let totalTimeMs = 0;
  if (tracker.startedAtMs !== null) {
    const endMs = tracker.endedAtMs ?? (state.status === 'idle' ? state.timeMs : state.timeMs);
    totalTimeMs = Math.max(0, endMs - tracker.startedAtMs);
  }

  const sequenceComplete = checkSequenceComplete(drill, state, tracker);
  const timePassed =
    drill.id === 1
      ? avgPromptFlick !== null && avgPromptFlick <= (drill.flickPar?.b ?? 420)
      : totalTimeMs <= drill.par.b;

  let flickPassed = true;
  if (drill.id === 1) {
    flickPassed = avgPromptFlick !== null && avgPromptFlick <= (drill.flickPar?.b ?? 420);
  } else if (drill.flickPar && flick.roundTripMs !== null) {
    flickPassed = flick.roundTripMs <= drill.flickPar.b;
  }

  const accuracyPassed =
    tracker.wRejected === 0 &&
    tracker.wWrongElement === 0 &&
    tracker.promptWrongElements === 0 &&
    tracker.qMisses.length === 0;

  let elementPassed = true;
  if (drill.requiresBufferedQ && !tracker.qHits.some((h) => h.autoAimed)) elementPassed = false;
  if (drill.forbidsBufferedQ && tracker.eqBufferSetCount > 0) elementPassed = false;
  if (drill.requiresRDetonation && !tracker.rDetonationHit) elementPassed = false;
  if (drill.requiresRFlash && !tracker.rFlashExecuted) elementPassed = false;
  if (drill.requiresRockExecute && !tracker.rockExecuteInDrill) elementPassed = false;
  if (drill.requiresPassiveReset && !tracker.passiveResetInDrill) elementPassed = false;

  const cleanlinessPassed = tracker.aaCanceledEarlyCount === 0 && tracker.wastedInputs === 0;

  const axes: AttemptAxes = {
    sequenceComplete,
    timePassed,
    flickPassed,
    accuracyPassed,
    cleanlinessPassed,
    elementPassed,
  };

  const completed = state.status === 'passed';
  const passed = completed && sequenceComplete;

  let grade: Grade = 'FAIL';
  if (passed) {
    let tier: number;
    if (drill.id === 1) {
      tier = avgPromptFlick !== null ? tierFromValue(avgPromptFlick, drill.flickPar ?? drill.par) : 0;
    } else {
      tier = tierFromValue(totalTimeMs, drill.par);
    }
    // S+ requires a fully clean run at the top speed/flick par.
    if (diagnostics.length > 0 || !cleanlinessPassed) {
      tier = Math.min(tier, 2);
    }
    if (!accuracyPassed) {
      tier = Math.min(tier, 1);
    }
    if (!elementPassed) {
      tier = Math.min(tier, 1);
    }
    if (!flickPassed) {
      tier = Math.min(tier, 2);
    }
    if (tier === 4 && diagnostics.length > 0) tier = 3;
    grade = gradeFromTier(tier);
  }

  const dummy = state.dummy;
  const lastCancel = tracker.aaCancelEvents[tracker.aaCancelEvents.length - 1] ?? null;

  return {
    drillId: drill.id,
    drillName: drill.name,
    mode: state.mode,
    grade,
    passed,
    completed,
    totalTimeMs,
    totalDamage: tracker.totalDamage,
    dummyHp: dummy ? dummy.hp : 0,
    dummyMaxHp: dummy ? dummy.maxHp : 0,
    dummyKilled: tracker.dummyKilled,
    dummyDeathAtMs: tracker.dummyDeathAtMs,
    flickTimeMs: flick.roundTripMs,
    targetToTerrainMs: flick.targetToTerrainMs,
    terrainToTargetMs: flick.terrainToTargetMs,
    avgPromptFlickMs: avgPromptFlick,
    promptFlicksMs: [...tracker.promptFlicksMs],
    peakCursorSpeed: flick.peakCursorSpeed,
    straightness: flick.straightness,
    aaCancelQuality: lastCancel ? lastCancel.quality : null,
    aaCancelDeltaMs: lastCancel ? lastCancel.deltaMs : null,
    canceledAAs: tracker.aaCanceledEarlyCount,
    wAttempts: tracker.wAttempts,
    wValid: tracker.wValid,
    wRejected: tracker.wRejected,
    wWrongElement: tracker.wWrongElement,
    passiveProcs: tracker.passiveProcs,
    passiveResets: tracker.passiveResets,
    rockExecutes: tracker.rockExecutes,
    rDetonations: tracker.rDetonations,
    rNoTerrainHits: tracker.rNoTerrainHits,
    rFlashOffsetMs:
      tracker.flashes.find((f) => f.rFlashOffsetMs !== undefined)?.rFlashOffsetMs ??
      tracker.rFlashOffsetsMs[0] ??
      null,
    rFlashLateMs: tracker.rFlashLateMs,
    eqBufferSetCount: tracker.eqBufferSetCount,
    eqAutoAimHits: tracker.eqAutoAimHits,
    qHitCount: tracker.qHits.length,
    qMissCount: tracker.qMisses.length,
    aaDamageCount: tracker.aaDamages.length,
    hydraCastCount: tracker.hydraCasts.length,
    igniteCastAtMs: tracker.igniteCastAtMs,
    defenseAngleDeg: tracker.defenseAngleDeg,
    wastedInputs: tracker.wastedInputs,
    axes,
    mistakes: diagnostics,
    diagnostics,
    events: state.events.map((ev) => ev),
    par: drill.par,
    flickPar: drill.flickPar,
  };
}

export function computeAveragePromptFlick(tracker: AttemptTracker): number | null {
  return average(tracker.promptFlicksMs);
}

export function clampSnapRadiusOverride(mode: 'guided' | 'challenge' | 'sandbox', value?: number): number | undefined {
  if (mode === 'challenge') return undefined;
  if (value === undefined) return undefined;
  return clamp(value, 0, 32);
}
