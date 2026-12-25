/*
 * Fakture iz Accessa -> oblik za CRM (podaci.js, uveziFakture).
 *
 *   node scripts/fakture-uvoz.js fakture-access.json fakture-crm.json
 *
 * Ulaz pravi scripts/fakture-izvoz.ps1. Faktura ostaje kakva je bila: broj, kupac, stavke, cijene i fiskalni broj
 * se ne ispravljaju. Id-evi su iz Accessa (access38), pa se uvoz može ponoviti bez duplikata.
 * Datoteke sadrže lične podatke kupaca: čuvati ih van repozitorija i obrisati poslije uvoza.
 */
const fs = require('fs');

const [, , ULAZ, IZLAZ] = process.argv;
const { config, dok, stv } = JSON.parse(fs.readFileSync(ULAZ, 'utf8'));
const t = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const r2 = (n) => Math.round(Number((Number(n || 0) * 100).toPrecision(12))) / 100; // kao u admin/js/faktura.js
const PDV = /^Obveznik nije u sistemu PDV-a\.?\s*/i; // štampa se iz Postavki

const stavkePo = new Map();
for (const s of [...stv].sort((a, b) => a.StvID - b.StvID)) {
  if (!t(s.Opis) && !s.Kol && !s.Cjn) continue; // prazan red
  if (!stavkePo.has(s.DokID)) stavkePo.set(s.DokID, []);
  stavkePo.get(s.DokID).push(s);
}

const fakture = dok.map((d) => {
  const m = /^\s*(\d+)\s*\/\s*(?:20)?(\d\d)\s*$/.exec(d.Broj || '');
  if (!m || !d.Datum) throw new Error(`Faktura bez ispravnog broja ili datuma: ID ${d.ID}, broj ${d.Broj}`);
  const stavke = (stavkePo.get(d.ID) || []).map((s) => ({ artikalId: null, sifra: null, opis: t(s.Opis), jm: t(s.JM), kol: s.Kol ?? 0, cijena: s.Cjn ?? 0, rabat: s.rbt || 0 }));
  const iznos = r2(stavke.reduce((a, s) => { const i = r2(s.cijena * s.kol); return a + r2(i - r2((i * s.rabat) / 100)); }, 0));
  return {
    id: `access${d.ID}`, godina: 2000 + Number(m[2]), broj: Number(m[1]), datum: d.Datum, datumIsp: d.DeliveryDate || null, placanje: t(d.Pay) || 'Virman',
    kupacId: null,
    kupac: { naziv: t(d.ppNaziv), adresa: t(d.ppAdresa), postanskiBroj: '', mjesto: t(d.ppMjesto), zemlja: t(d.ppZemlja), idBroj: t(d.ppID), pdvBroj: t(d.D) },
    stavke, napomena: [t(d.Napomena), t(d.Napomena2).replace(PDV, '')].filter(Boolean).join('\n'), iznos,
    // Access pamti samo broj fiskalnog računa, bez datuma i vremena. Kasi je slao cijenu odsječenu na 2 decimale.
    fiskalni: d.Frn ? { broj: String(d.Frn), datum: '', vrijeme: '', iznos: r2(stavke.reduce((a, s) => a + r2(s.kol * (Math.floor(s.cijena * 100) / 100)), 0)) } : null, reklamirani: null, nalog: null,
    // Bez fiskalnog broja i s cijenom 0: predračun, a isporuke po njemu su posebne fakture.
    ...(!d.Frn && !iznos ? { vrsta: 'predracun' } : {}),
    izvor: 'access',
  };
});
const poRedu = (a, b) => a.godina - b.godina || a.broj - b.broj || a.datum.localeCompare(b.datum);
fakture.sort(poRedu);

/* ---------- Spisak kupaca: podaci sa zadnje fakture, bez očitih grešaka u kucanju čestih imena ---------- */

function razlika(a, b) {
  let red = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i += 1) {
    const novi = [i];
    for (let j = 1; j <= b.length; j += 1) novi[j] = Math.min(novi[j - 1] + 1, red[j] + 1, red[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    red = novi;
  }
  return red[b.length];
}
const poKupcu = new Map();
for (const f of fakture) if (f.kupac.naziv) poKupcu.set(f.kupac.naziv, [...(poKupcu.get(f.kupac.naziv) || []), f]);
const cesti = [...poKupcu].filter(([, l]) => l.length >= 20).map(([n]) => n);
const kupci = {};
const greske = [];
for (const [naziv, lista] of poKupcu) {
  if (!cesti.includes(naziv) && cesti.some((c) => razlika(c, naziv) <= 2)) { greske.push(naziv); continue; }
  const id = lista[0].id.replace('access', 'kupac');
  kupci[id] = lista[lista.length - 1].kupac;
  for (const f of lista) f.kupacId = id;
}

/* ---------- Spisak artikala: ujednačeni nazivi i zadnja cijena. Tekst na fakturama ostaje kakav je bio. ---------- */

function artikal(opis, jm) {
  const j = jm.toLowerCase();
  const m = /^Jaja klasa "(S|M|L|XL)"\s*(\(?30\/1\)?)?$/.exec(opis);
  if (m) return /^š/.test(j) || (m[2] && !j) ? [`Jaja klasa "${m[1]}" (30/1)`, 'školjka'] : m[2] ? null : [`Jaja klasa "${m[1]}"`, 'kom'];
  if (!/\p{L}/u.test(opis)) return null; // npr. "20"
  if (/^Sir /.test(opis)) return [opis, 'kom'];
  return [opis.replace('Kukururna', 'Kukuruzna'), j === 'komad' ? 'kom' : j];
}
const artikli = {};
const poNazivu = new Map();
for (const f of fakture) {
  f.stavke.forEach((s, i) => {
    const a = artikal(s.opis, s.jm);
    if (!a) return;
    const k = a.join('|');
    if (!poNazivu.has(k)) {
      const id = `${f.id.replace('access', 'artikal')}x${i}`;
      poNazivu.set(k, id);
      artikli[id] = { sifra: 1000 + poNazivu.size, naziv: a[0], jm: a[1], cijena: 0 };
    }
    const id = poNazivu.get(k);
    if (s.cijena) artikli[id].cijena = s.cijena;
    if (s.opis === a[0] && s.jm === a[1]) Object.assign(s, { artikalId: id, sifra: artikli[id].sifra });
  });
}

const red = (x) => String(x || '').split(/\r?\n/).map((y) => y.trim()).filter(Boolean).join('\n');
const postavke = { zaglavlje: red(config[0]?.memo), podnozje: red(config[0]?.memo_footer) };
fs.writeFileSync(IZLAZ, JSON.stringify({ fakture, kupci, artikli, postavke }));

for (const g of [...new Set(fakture.map((f) => f.godina))]) {
  const l = fakture.filter((f) => f.godina === g);
  console.log(`${g}: ${l.length} dokumenata, ${r2(l.reduce((a, f) => a + f.iznos, 0)).toFixed(2)} KM, fiskalizovano ${l.filter((f) => f.fiskalni).length}, predračuna ${l.filter((f) => f.vrsta).length}, zadnji broj ${Math.max(...l.map((f) => f.broj))}`);
}
console.log(`Kupaca ${Object.keys(kupci).length} (nije u spisku, greška u kucanju: ${greske.join('; ') || '-'})`);
console.log(`Artikli:\n${Object.values(artikli).map((a) => `  ${a.sifra} ${a.naziv}, ${a.jm}, ${a.cijena}`).join('\n')}`);
