/**
 * RiftDodge — Simulation math & deterministic PRNG
 * -----------------------------------------------------------------------------
 * Pure TypeScript helpers shared by the simulation engine. No DOM, Canvas,
 * React, or browser globals are used here so everything runs headlessly.
 */

import type { Vec2 } from '../types/game';

/** Clamp `value` into the inclusive range [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Euclidean distance between two points. */
export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Squared distance between two points (avoids a sqrt for comparisons). */
export function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Unit vector in the direction of `v`; returns {0,0} for a zero vector. */
export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1e-9) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

/** Dot product of two vectors. */
export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

/** Vector from an angle (radians) with optional length. */
export function vecFromAngle(angle: number, length = 1): Vec2 {
  return { x: Math.cos(angle) * length, y: Math.sin(angle) * length };
}

/**
 * Exact shortest distance from point `p` to segment `a`–`b`.
 * Handles projection clamped to both endpoints (no infinite line math).
 */
export function pointToSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq > 1e-12 ? (apx * abx + apy * aby) / lenSq : 0;
  t = clamp(t, 0, 1);
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  return Math.hypot(p.x - cx, p.y - cy);
}

/** Clamp a point inside the arena with the given margin, returning a new point. */
export function clampToArenaPoint(
  arenaWidth: number,
  arenaHeight: number,
  p: Vec2,
  margin = 28,
): Vec2 {
  const maxX = Math.max(margin, arenaWidth - margin);
  const maxY = Math.max(margin, arenaHeight - margin);
  return {
    x: clamp(p.x, margin, maxX),
    y: clamp(p.y, margin, maxY),
  };
}

/**
 * Mulberry32 deterministic PRNG.
 * Mutates `state.rngState` and returns a float in [0, 1).
 * Same initial state + same call order always produces the same sequence.
 */
export function nextRandom(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Deterministic float in [min, max) using the state's PRNG. */
export function randRange(state: { rngState: number }, min: number, max: number): number {
  return min + nextRandom(state) * (max - min);
}

/** Deterministic integer in [min, max] (inclusive) using the state's PRNG. */
export function randInt(state: { rngState: number }, min: number, max: number): number {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(nextRandom(state) * (hi - lo + 1));
}
