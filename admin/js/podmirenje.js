/*
 * Uplate koje nisu upisane uz samu stavku: kupac plati unaprijed po predračunu (red s cijenom 0 i iznosom u "Plaćeno"),
 * pa mu se poslije isporučuje, ili se stara stavka plati kasnije zasebnim redom.
 *
 * Višak iz takvog reda odbija se od neplaćenih stavki istog kupca (ili dobavljača), od najstarije, posebno za
 * prihode i rashode. U bazi se ništa ne mijenja: računa se pri svakom prikazu, a zbir kolone "Nije plaćeno" ostaje isti,
 * samo ga više ne čine stavke koje su već plaćene.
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

const stavki = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'stavka' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'stavke' : 'stavki'}`;

// Objašnjenje za ćeliju "Nije plaćeno": naslov i redovi [opis, iznos]; null ako se red ne veže ni za jednu drugu uplatu.
export function objasnjenje(r) {
  const p = podmireno.get(r);
  if (!p) return null;
  const datum = (x) => prikaziDatum(x.datum) || 'bez datuma';
  if (!p.uplata) {
    const prve = p.veze.slice(0, 4);
    const redovi = prve.map((v) => [`Uplata ${datum(v.r)}`, v.iznos]);
    if (p.veze.length > prve.length) redovi.push([`Još ${p.veze.length - prve.length} uplata`, p.veze.slice(prve.length).reduce((a, v) => a + v.iznos, 0)]);
    return { naslov: p.cijelo ? 'Podmireno uplatom' : 'Djelimično podmireno', redovi, kraj: ['Ostaje za platiti', p.ostaje] };
  }
  const prvi = datum(p.veze[0].r);
  const zadnji = datum(p.veze.at(-1).r);
  return {
    naslov: 'Uplata se odbija od stavki',
    redovi: [['Uplaćeno više', p.ukupno], [`Iskorišteno: ${stavki(p.veze.length)}, ${prvi === zadnji ? prvi : `${prvi} – ${zadnji}`}`, p.ukupno - p.ostaje]],
    kraj: ['Preostalo', p.ostaje],
  };
}
export const objasnjenjeTekst = (r) => { const o = objasnjenje(r); return o ? `${o.naslov}\n${[...o.redovi, o.kraj].map(([t, n]) => `${t}: ${km(n)} KM`).join('\n')}` : ''; };
