/**
 * Deterministic pseudo-random number generator (Mulberry32).
 * Ensures simulated consumption histories and seed states are reproducible.
 * @module data/prng
 */

/**
 * Create a seeded deterministic PRNG function returning floats in [0, 1).
 * @param {number} seed - 32-bit integer seed.
 * @returns {() => number} Next random float generator.
 */
export function createPrng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
