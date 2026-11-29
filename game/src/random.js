// A tiny seeded random source (mulberry32) so screenshot scenes and preset
// builds are identical on every run: same seed, same sandbox.
export function makeRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function pick(rand, list) { return list[Math.floor(rand() * list.length) % list.length]; }
