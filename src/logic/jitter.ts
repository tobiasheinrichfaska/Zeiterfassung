/**
 * The random spread of the 15-minute retries (time stamps, running PDF): each round waits the base time
 * plus 0 to 2 minutes, so two devices do not keep asking at the same moment. Pure: the random number
 * comes in (in [0, 1), like `Math.random()`); anything outside is clamped, NaN counts as 0.
 */
export const JITTER_MAX_MS = 120_000;

export function withJitter(baseMs: number, random: number): number {
  const r = Number.isNaN(random) ? 0 : Math.min(Math.max(random, 0), 1);
  return baseMs + Math.floor(r * JITTER_MAX_MS);
}
