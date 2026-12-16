// Coordonatele locale ale aplicației (vezi PLAN §2.2 și scripts/oras1989/).
// X = est, Z = sud, Y = înălțime; metri; originea în Piața Operei.
export const ORIGINE_STEREO70 = { E: 206586, N: 479616 };
/** Altitudinea terenului la origine (Copernicus GLO-30, teren aproximativ). */
export const ALT_ORIGINE = 89.16;

/** Stereo 70 → local */
export function dinStereo70(E: number, N: number): [number, number] {
  return [E - ORIGINE_STEREO70.E, -(N - ORIGINE_STEREO70.N)];
}
