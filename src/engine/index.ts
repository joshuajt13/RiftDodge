/**
 * RiftDodge — Simulation engine public API
 * -----------------------------------------------------------------------------
 * Pure TypeScript. Import everything from `src/engine` (never DOM/Canvas/React).
 */

export {
  createGameState,
  applyCommand,
  stepSimulation,
  drainEvents,
  pointInExecuteX,
  getHookAccuracyPct,
} from './simulation';

export {
  clamp,
  dist,
  distSq,
  normalize,
  dot,
  vecFromAngle,
  pointToSegmentDistance,
  clampToArenaPoint,
  nextRandom,
  randRange,
  randInt,
} from './math';

export {
  PROJECTILE_COLORS,
  MODE_SPAWN_CONFIGS,
  getModeSpawnConfig,
  createModeDummies,
  spawnDummy,
  updateDummies,
  updateSpawner,
  spawnAmbusher,
  updateAmbushers,
  pickFarDummyPos,
  MIN_DUMMY_SPAWN_DIST,
  spawnBolt,
  spawnAoeRing,
  spawnBeam,
  spawnProjectileOfKind,
  defaultIncomingEnabled,
} from './spawner';

export type {
  ModeSpawnConfig,
  BoltSpawnOptions,
  AoeRingSpawnOptions,
  BeamSpawnOptions,
} from './spawner';
