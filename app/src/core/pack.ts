// Citește pachetele binare scrise de scripts/oras1989/construieste_oras.py.
// Un pachet = <nume>.json (descriere) + <nume>.bin (tablouri concatenate, aliniate la 4 octeți).

type TipTablou = 'u8' | 'u16' | 'u32' | 'i32' | 'f32';
interface DescriereTablou { tip: TipTablou; offset: number; lungime: number }
export interface MetaPachet {
  format: 'pachet1';
  nr: number;
  tablouri: Record<string, DescriereTablou>;
  legende?: Record<string, Record<string, string>>;
  [k: string]: unknown;
}
export type Tablou = Uint8Array | Uint16Array | Uint32Array | Int32Array | Float32Array;
export interface Pachet { meta: MetaPachet; t: Record<string, Tablou> }

const CONSTRUCTORI = { u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };

export async function incarcaPachet(baza: string): Promise<Pachet> {
  const [meta, buf] = await Promise.all([
    fetch(`${baza}.json`).then((r) => { if (!r.ok) throw new Error(`${baza}.json: ${r.status}`); return r.json() as Promise<MetaPachet>; }),
    fetch(`${baza}.bin`).then((r) => { if (!r.ok) throw new Error(`${baza}.bin: ${r.status}`); return r.arrayBuffer(); }),
  ]);
  const t: Record<string, Tablou> = {};
  for (const [nume, d] of Object.entries(meta.tablouri)) {
    t[nume] = new CONSTRUCTORI[d.tip](buf, d.offset, d.lungime);
  }
  return { meta, t };
}

/** Iterează inelele unui poligon: callback(inelStart, inelSfarsit) în indici de vertex. */
export function inele(p: Pachet, f: number): Array<[number, number]> {
  const fr = p.t.featInel as Uint32Array, iv = p.t.inelVert as Uint32Array;
  const out: Array<[number, number]> = [];
  for (let r = fr[f]; r < fr[f + 1]; r++) out.push([iv[r], iv[r + 1]]);
  return out;
}
