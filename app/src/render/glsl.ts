// Fragmente GLSL comune: zgomot, ceață, culori de hîrtie.
import * as THREE from 'three';

export const ZGOMOT = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float zgomot(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * zgomot(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
`;

/** Ceață spre culoarea „aerului” (hîrtie ziua, gri închis noaptea). */
export const CEATA = /* glsl */ `
uniform vec3 uCeataCuloare;
uniform float uCeataDensitate;
vec3 aplicaCeata(vec3 c, vec3 pozLume) {
  float d = length(pozLume - cameraPosition);
  float f = 1.0 - exp(-pow(d * uCeataDensitate, 2.0));
  return mix(c, uCeataCuloare, clamp(f, 0.0, 1.0));
}
`;

/** Uniformele comune tuturor materialelor (aceleași obiecte, partajate). */
export const uniformeComune = {
  uCeataCuloare: { value: new THREE.Color('#e9e5dc') },
  uCeataDensitate: { value: 0.0 },
  uTimp: { value: 0 },
};
