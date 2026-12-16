// Vehiculele (PLAN §5.3): volume simple, la scară, cu fața spre +z local.
// Doar silueta generală — fără detalii care ar sugera o precizie pe care nu o avem.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehiculDispozitiv } from '../core/date';

export type TipVehicul = VehiculDispozitiv['tip'];
/** lungime, lățime (pentru așezare) */
export const GABARIT: Record<TipVehicul, [number, number]> = {
  tab: [7.5, 2.9], tanc: [9.0, 3.3], camion: [7.4, 2.5], aro: [4.0, 1.8], auto: [4.3, 1.7], pompieri: [7.8, 2.5], troleibuz: [11.0, 2.5],
};

function piese(lista: Array<[THREE.BufferGeometry, number, number, number, number?, number?]>) {
  return mergeGeometries(lista.map(([g, x, y, z, rx = 0, rz = 0]) => {
    g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
    const n = g.index ? g.toNonIndexed() : g;
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', n.attributes.position); c.setAttribute('normal', n.attributes.normal);
    return c;
  }))!;
}
const B = (w: number, h: number, l: number) => new THREE.BoxGeometry(w, h, l);
const roata = (r: number, w: number) => new THREE.CylinderGeometry(r, r, w, 10);
function roti(r: number, w: number, xs: number, zs: number[]): Array<[THREE.BufferGeometry, number, number, number, number?, number?]> {
  return zs.flatMap((z) => [[roata(r, w), -xs, r, z, 0, Math.PI / 2], [roata(r, w), xs, r, z, 0, Math.PI / 2]] as Array<[THREE.BufferGeometry, number, number, number, number?, number?]>);
}

export function geometrieVehicul(tip: TipVehicul): THREE.BufferGeometry {
  switch (tip) {
    case 'tab': // transportor blindat amfibiu 8×8 (TAB-71/77): carenă cu botul teșit, turelă mică
      return piese([
        [B(2.7, 1.1, 5.6), 0, 1.25, -0.6], [B(2.5, 0.8, 1.6), 0, 1.05, 2.8, -0.5], [B(2.4, 0.35, 5.0), 0, 1.95, -0.6],
        [new THREE.CylinderGeometry(0.55, 0.65, 0.5, 10), 0, 2.38, 0.6], [new THREE.CylinderGeometry(0.06, 0.06, 1.6, 5), 0, 2.45, 1.6, Math.PI / 2],
        ...roti(0.55, 0.35, 1.25, [-2.9, -1.6, 0.4, 1.7]),
      ]);
    case 'tanc': // T-55: șasiu pe șenile, turelă rotundă, tun lung
      return piese([
        [B(3.2, 0.9, 6.2), 0, 0.95, 0], [B(0.6, 0.9, 6.4), -1.4, 0.45, 0], [B(0.6, 0.9, 6.4), 1.4, 0.45, 0],
        [new THREE.SphereGeometry(1.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.4, -0.3],
        [new THREE.CylinderGeometry(0.09, 0.11, 4.2, 6), 0, 1.9, 2.6, Math.PI / 2],
      ]);
    case 'camion': // DAC 665: cabină + platformă cu prelată
      return piese([
        [B(2.3, 1.6, 1.9), 0, 1.75, 2.6], [B(2.4, 0.4, 5.2), 0, 1.15, -0.9], [B(2.3, 1.7, 5.0), 0, 2.2, -0.9],
        ...roti(0.5, 0.35, 1.0, [2.6, -0.6, -2.0]),
      ]);
    case 'pompieri':
      return piese([
        [B(2.3, 1.5, 1.8), 0, 1.65, 3.0], [B(2.4, 1.9, 5.6), 0, 1.85, -0.7], [B(0.5, 0.15, 5.4), 0, 2.9, -0.6],
        ...roti(0.5, 0.35, 1.0, [2.9, -0.4, -2.4]),
      ]);
    case 'aro':
      return piese([[B(1.75, 0.8, 4.0), 0, 0.85, 0], [B(1.6, 0.75, 2.3), 0, 1.6, -0.5], ...roti(0.36, 0.25, 0.8, [1.3, -1.3])]);
    case 'auto': // Dacia 1300 / Lada
      return piese([[B(1.65, 0.6, 4.3), 0, 0.6, 0], [B(1.5, 0.55, 2.1), 0, 1.15, -0.2], ...roti(0.3, 0.22, 0.75, [1.3, -1.3])]);
    case 'troleibuz':
      return piese([
        [B(2.5, 2.6, 11.0), 0, 1.75, 0], [B(0.08, 0.08, 5.5), -0.4, 4.2, -2.2, -0.35], [B(0.08, 0.08, 5.5), 0.4, 4.2, -2.2, -0.35],
        ...roti(0.5, 0.3, 1.05, [3.6, -3.4]),
      ]);
  }
}
