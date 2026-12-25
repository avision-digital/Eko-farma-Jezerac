/* Faktura: obračun, zadane postavke i prazni zapisi. Zajedničko za ekran faktura i štampu. */
import { danasIso } from './format.js';
import { noviId } from './podaci.js';

// Zaokruživanje na 2 decimale bez greške pokretnog zareza (3,325 -> 3,33).
export const r2 = (n) => Math.round(Number((Number(n || 0) * 100).toPrecision(12))) / 100;

// Kao kasa u režimu Veleprodaja: iznos stavke, pa zaokružen rabat.
export function obracun(s) {
  const iznos = r2((s.cijena || 0) * (s.kol || 0));
  const rabat = r2((iznos * (s.rabat || 0)) / 100);
  return { iznos, rabat, ukupno: r2(iznos - rabat) };
}
export const ukupno = (stavke) => r2((stavke || []).reduce((a, s) => a + obracun(s).ukupno, 0));
export const oznaka = (f) => `${f.broj ?? '?'}/${f.godina ?? ''}`;
// Predračuni su iz Accessa (isti niz brojeva, cijena 0): samo se gledaju i štampaju, na kasu ne idu.
export const jePredracun = (f) => f.vrsta === 'predracun';
export const PLACANJE = ['Virman', 'Gotovina', 'Kartica', 'Ček'];

export const ZADANE_POSTAVKE = {
  zaglavlje: 'Eko farma „Jezerac“\nKonatur 10A, 72270 Travnik\nID broj: 4338235090002\nTel: 061 366 168, 061 278 300\nE-mail: ekofarma.jezerac@gmail.com',
  podnozje: '',
  pdvTekst: 'Obveznik nije u sistemu PDV-a.',
  mjesto: 'Travnik',
  tekstovi: [],
  placanje: 'Virman',
  stopa: 'A',
  prviBroj: {},
};

export const prazanKupac = () => ({ naziv: '', adresa: '', postanskiBroj: '', mjesto: '', zemlja: 'BiH', idBroj: '', pdvBroj: '' });
export const praznaStavka = () => ({ artikalId: null, sifra: null, opis: '', jm: '', kol: null, cijena: null, rabat: 0 });
export const praznaStavkaJe = (s) => !String(s.opis || '').trim() && !s.cijena && !s.kol;

export function novaFaktura(broj, godina, postavke) {
  const d = danasIso();
  return {
    id: noviId(), godina, broj, datum: d, datumIsp: d, placanje: postavke.placanje || 'Virman',
    kupacId: null, kupac: prazanKupac(), stavke: [praznaStavka()], napomena: '', iznos: 0,
    fiskalni: null, reklamirani: null, nalog: null, kreirano: new Date().toISOString(),
  };
}
