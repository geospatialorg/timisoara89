// Datele istorice pentru aplicație, generate de scripts/build_app_data.py din registrele din cercetare/date/.
// Timpul: minute de la 15 decembrie 1989, 00:00 (ora României).

export interface Eveniment {
  id: string;
  t: number; tSf: number | null; precizieOra: string;
  loc: string; locAzi: string; zona: string;
  tip: string; descriere: string; actori: string; nr: string;
  importanta: number;
  sursa: string; citat: string;
  x: number | null; z: number | null; precizie: string; raza: number | null;
  victime: string[];
  /** textul liber din cronologie despre victime și cum a fost făcută legătura cu registrul */
  victimeText?: string; legaturaVictime?: string;
  /** cîți demonstranți descrie evenimentul (null = nu e o mulțime); estimat = număr dedus de noi din „mii”, „sute” sau lipsă */
  multime?: number | null; multimeEstimata?: boolean;
}

export interface VehiculDispozitiv { tip: 'tab' | 'tanc' | 'camion' | 'aro' | 'auto' | 'pompieri' | 'troleibuz'; n: number; estimat: boolean }

/** Un dispozitiv de forțe din dispozitive_forte_geo.csv. */
export interface Dispozitiv {
  id: string;
  t: number; tSf: number; oraCunoscuta: boolean;
  /** exactă (din registru) · sursa (perioadă din text) · reper (ancorat în cronologie) · presupus · zi (necunoscut) */
  precizieOra: string; metodaOra: string;
  loc: string; x: number; z: number; raza: number | null; precizie: string;
  unitate: string; structura: string; tip: string;
  efectiv: number; efectivEstimat: boolean; efectivText: string;
  vehicule: VehiculDispozitiv[]; vehiculeText: string;
  civil: boolean; echipament: string; foc: string;
  sursa: string; citat: string;
}

export interface Victima {
  id: string;
  statut: string;                    // decedat / rănit / maltratat / …
  nume: string | null;               // doar pentru decedați (răniții: PLAN §8.2)
  varsta: number | null; profesia: string | null; sex: string | null;
  t: number | null; oraText: string; data: string;
  loc: string; zona: string;
  x: number | null; z: number | null; precizie: string; raza: number | null;
  /** true dacă punctul a fost ales (determinist) în zona documentată, pe spațiu public */
  plasat?: boolean;
  incinerat: boolean; nrPersoane: number;
  spital?: boolean;                  // a murit mai tîrziu, la spital: doar în contor și în „Cei căzuți”, nu în scene
  sursa: string; citat: string; incertitudini: string;
}

export interface Sursa { id: string; autor: string; titlu: string; an: string; url: string; licenta: string; tip: string }

export interface DateIstorice { evenimente: Eveniment[]; victime: Victima[]; surse: Sursa[]; dispozitive: Dispozitiv[]; generat: string; trepte?: import('../scene/trepte').Trepte[] }

export async function incarcaDate(): Promise<DateIstorice> {
  const r = await fetch('data/istorie.json');
  if (!r.ok) throw new Error('data/istorie.json lipsește — rulează scripts/build_app_data.py');
  return r.json();
}

// ---------------------------------------------------------------- timp
export const ZILE = ['15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26'];
const LUNA = 'decembrie';

export function zi(t: number) { return 15 + Math.floor(t / 1440); }
export function formatOra(t: number) {
  const m = ((Math.floor(t) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function formatData(t: number) { return `${zi(t)} ${LUNA} 1989`; }

/** Poziția soarelui, aproximativ, pentru Timișoara la mijlocul lui decembrie (răsărit ≈ 07:40, apus 16:51). */
/**
 * Un moment primește pată de sînge doar dacă sursele semnalează victime acolo: decedați legați de el
 * sau morți/răniți în textul cronologiei (nu „cadavre” duse la morgă). Pe 16 decembrie nu a murit nimeni:
 * nicio pată în acea zi. Celelalte momente au doar un reper de cerneală.
 */
export function cuVictime(e: Eveniment): boolean {
  if (e.t < 2 * 1440) return false; // înainte de 17 dec., 00:00
  return e.victime.length > 0 || (!!e.victimeText && !/cadavr/i.test(e.victimeText));
}

export function zi_sau_noapte(t: number): number {
  const m = ((t % 1440) + 1440) % 1440;
  const rasarit = 7 * 60 + 40, apus = 16 * 60 + 51, crep = 35;
  if (m < rasarit - crep || m > apus + crep) return 1;
  if (m < rasarit + crep) return 1 - (m - (rasarit - crep)) / (2 * crep);
  if (m > apus - crep) return (m - (apus - crep)) / (2 * crep);
  return 0;
}
