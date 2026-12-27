/*
 * Uplate koje nisu upisane uz samu stavku: kupac plati unaprijed po predračunu (red s cijenom 0 i iznosom u "Plaćeno"),
 * pa mu se poslije isporučuje, ili se stara stavka plati kasnije zasebnim redom.
 *
 * Kolona "Nije plaćeno" je kao u Accessu: iznos minus plaćeno u tom redu (isporuka 108, uplata -108). Po njoj bi takav
 * kupac ispao dužan za svaku isporuku, pa se ovdje višak iz uplata odbija od neplaćenih stavki istog kupca (ili
 * dobavljača), od najstarije, posebno za prihode i rashode. To koriste filter "Veće od 0" i dugovanja u Pregledu.
 * U bazi se ništa ne mijenja, a zbir je isti.
 */
import { vrstaOd, podmireno } from './kolone.js';
import { prikaziDatum, km } from './format.js';

const PRAG = 0.005; // pola feninga
const poDatumu = (a, b) => (a.r.datum || '9999').localeCompare(b.r.datum || '9999') || (a.r.rb ?? Infinity) - (b.r.rb ?? Infinity) || String(a.r.id).localeCompare(String(b.r.id));

export const kljucPartnera = (dob) => String(dob ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

export function rasporedi(redovi) {
  const racuni = new Map();
  for (const r of redovi) {
    podmireno.delete(r);
    const vrsta = vrstaOd(r.pr);
    const partner = kljucPartnera(r.dob);
    if (!vrsta || !partner) continue;
    const razlika = (r.cjn ?? 0) * (r.kol ?? 0) - (r.isplata ?? 0);
    if (Math.abs(razlika) < PRAG) continue;
    const k = `${vrsta}|${partner}`;
    if (!racuni.has(k)) racuni.set(k, { dug: [], visak: [] });
    racuni.get(k)[razlika > 0 ? 'dug' : 'visak'].push({ r, ukupno: Math.abs(razlika), ostaje: Math.abs(razlika), veze: [] });
  }
  for (const { dug, visak } of racuni.values()) {
    if (!dug.length || !visak.length) continue;
    dug.sort(poDatumu);
    visak.sort(poDatumu);
    let i = 0;
    for (const d of dug) {
      while (d.ostaje >= PRAG && i < visak.length) {
        const u = visak[i];
        const iznos = Math.min(d.ostaje, u.ostaje);
        d.ostaje -= iznos;
        u.ostaje -= iznos;
        d.veze.push({ r: u.r, iznos });
        u.veze.push({ r: d.r, iznos });
        if (u.ostaje < PRAG) i += 1;
      }
    }
    const upisi = (x, uplata) => { if (x.veze.length) podmireno.set(x.r, { uplata, nije: uplata ? -x.ostaje : x.ostaje, ukupno: x.ukupno, ostaje: x.ostaje, cijelo: x.ostaje < PRAG, veze: x.veze }); };
    dug.forEach((x) => upisi(x, false));
    visak.forEach((x) => upisi(x, true));
  }
}

// Objašnjenje za stavku koju je uplata samo dijelom pokrila: redovi [opis, iznos] i koliko ostaje; inače null.
export function objasnjenje(r) {
  const p = podmireno.get(r);
  if (!p || p.uplata || p.cijelo) return null;
  return {
    naslov: 'Djelimično plaćeno',
    redovi: [['Iznos stavke bez uplate', p.ukupno], ...p.veze.map((v) => [`Uplata ${prikaziDatum(v.r.datum) || 'bez datuma'}`, -v.iznos])],
    kraj: ['Ostaje za platiti', p.ostaje],
  };
}
export const objasnjenjeTekst = (r) => { const o = objasnjenje(r); return o ? `${o.naslov}\n${[...o.redovi, o.kraj].map(([t, n]) => `${t}: ${km(n)} KM`).join('\n')}` : ''; };
