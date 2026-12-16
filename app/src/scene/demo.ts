// Scenă DEMONSTRATIVĂ de stil (faza 3, PLAN §9.1): mulțime în Piața Operei și un cordon în fața
// Catedralei. NU e o reconstituire: numărul, pozițiile și formația sînt inventate pentru a judeca
// hașurile, tremurul și culorile. Se activează cu ?demo în URL.
import { incarcaPachet } from '../core/pack';
import type { Teren } from './teren';
import { TIP_OM, type Om } from './oameni';

function inPoligon(x: number, z: number, xy: Float32Array, a: number, b: number) {
  let inside = false;
  for (let i = a, j = b - 1; i < b; j = i++) {
    const xi = xy[i * 2], zi = xy[i * 2 + 1], xj = xy[j * 2], zj = xy[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export async function multimeDemo(teren: Teren, n = 3000): Promise<{ oameni: Om[]; centru: [number, number] }> {
  const p = await incarcaPachet('data/oras/piete');
  const fr = p.t.featInel as Uint32Array, iv = p.t.inelVert as Uint32Array, xy = p.t.xy as Float32Array;
  const cutie = [-150, -40, 60, 290];
  const poligoane: Array<[number, number]> = [];
  for (let f = 0; f < p.meta.nr; f++) {
    const a = iv[fr[f]], b = iv[fr[f] + 1];
    let cx = 0, cz = 0;
    for (let i = a; i < b; i++) { cx += xy[i * 2]; cz += xy[i * 2 + 1]; }
    cx /= b - a; cz /= b - a;
    if (cx > cutie[0] && cx < cutie[2] && cz > cutie[1] && cz < cutie[3]) poligoane.push([a, b]);
  }
  // axa pieței: de la Operă spre Catedrală
  const dx = -166, dz = 405, L = Math.hypot(dx, dz), ax = dx / L, az = dz / L;
  const px = az, pz = -ax; // perpendiculara
  const C = [-100, 282];
  const oameni: Om[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // cordonul: două rînduri, cu fața spre mulțime
  const rotForte = Math.atan2(-ax, -az);
  for (let r = 0; r < 2; r++) for (let i = -32; i <= 32; i++) {
    const x = C[0] + px * i * 1.25 + ax * r * 1.1, z = C[1] + pz * i * 1.25 + az * r * 1.1;
    oameni.push({ x, z, y: teren.inaltime(x, z), rot: rotForte, tip: TIP_OM.armata, scara: 1.0 });
  }
  // trupe de intervenție MI (căști albe), lateral
  for (let i = 0; i < 24; i++) {
    const x = C[0] + px * (48 + (i % 3) * 1.3) - ax * (10 + Math.floor(i / 3) * 1.3);
    const z = C[1] + pz * (48 + (i % 3) * 1.3) - az * (10 + Math.floor(i / 3) * 1.3);
    oameni.push({ x, z, y: teren.inaltime(x, z), rot: rotForte, tip: TIP_OM.interventieMI });
  }
  // mulțimea: în piață, la cel puțin 14 m de cordon, cu fața spre Catedrală
  let incercari = 0;
  const lim = C[0] * ax + C[1] * az - 14;
  while (oameni.length < n && incercari++ < n * 60) {
    const x = cutie[0] + rnd() * (cutie[2] - cutie[0]), z = cutie[1] + rnd() * (cutie[3] - cutie[1]);
    if (x * ax + z * az > lim) continue;
    if (!poligoane.some(([a, b]) => inPoligon(x, z, xy, a, b))) continue;
    // mai dens spre cordon
    const dist = lim - (x * ax + z * az);
    if (rnd() > Math.exp(-dist / 160)) continue;
    const rot = Math.atan2(ax, az) + (rnd() - 0.5) * 1.4;
    oameni.push({ x, z, y: teren.inaltime(x, z), rot, tip: TIP_OM.demonstrant, scara: 0.92 + rnd() * 0.14, mers: rnd() < 0.15 ? 1 : 0 });
  }
  // cîțiva securiști în civil în mulțime (bruni, fără tremur)
  for (let i = 0; i < 12; i++) {
    const k = Math.floor(rnd() * (oameni.length - 200)) + 200;
    if (oameni[k].tip === TIP_OM.demonstrant) oameni[k].tip = TIP_OM.civilSecuritate;
  }
  return { oameni, centru: [-60, 180] };
}
