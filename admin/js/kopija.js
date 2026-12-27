/*
 * Rezervna kopija CRM-a: finansije i fakture (s kupcima, artiklima i postavkama faktura).
 *
 * Firebase na besplatnom planu nema automatskih kopija, pa vlasnik preuzima jednu datoteku sa svim podacima
 * (CRM, tab Kopija, ili podsjetnik u Finansijama poslije 7 dana). Finansije se iz nje vraćaju tačno kakve su bile, isti redovi
 * s istim oznakama. Fakture se vraćaju oprezno (vidi zaVracanje): novije se ne brišu, a fiskalizovana se nikad
 * ne vraća na stanje prije fiskalnog računa. Datoteke napravljene prije faktura (verzija 1) i dalje vrijede.
 * Verzija za Excel je ista tabela kao u CRM-u, da se podaci mogu otvoriti i bez stranice.
 */
import { POLJA, mjesecOd } from './podaci.js';
import { KOLONE } from './kolone.js';
import { rasporedi } from './podmirenje.js';
import { prikaziDatum, km, cijeli } from './format.js';

export const VRSTA = 'eko-farma-jezerac/troskovi';
export const PODSJETI_DANA = 7;

const BROJEVI = new Set(['uplata', 'isplata', 'kol', 'cjn', 'iz1', 'iz2', 'iz3', 'iz4']);
const ID = /^[A-Za-z0-9_-]{1,60}$/;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');
const zaokruzi = (n) => Math.round(n * 100) / 100;

// Isti redoslijed kao u tabeli CRM-a: po datumu, pa po broju iz Accessa; redovi bez datuma na kraju.
const poRedu = (a, b) => (a.datum || '9999').localeCompare(b.datum || '9999') || (a.rb ?? Infinity) - (b.rb ?? Infinity) || String(a.id).localeCompare(String(b.id));

// Samo polja troška (kao u Accessu), bez pomoćnih polja tabele.
function cistRed(r) {
  const o = { id: r.id };
  if (Number.isFinite(r.rb)) o.rb = r.rb;
  for (const k of POLJA) o[k] = r[k] ?? null;
  return o;
}

export function zbirovi(redovi) {
  let iznos = 0;
  let placeno = 0;
  for (const r of redovi) {
    iznos += (r.cjn ?? 0) * (r.kol ?? 0);
    placeno += r.isplata ?? 0;
  }
  return { iznos: zaokruzi(iznos), placeno: zaokruzi(placeno) };
}

export function opisRedova(redovi) {
  const datumi = redovi.map((r) => r.datum).filter(Boolean).sort();
  const z = zbirovi(redovi);
  const period = datumi.length ? `, od ${prikaziDatum(datumi[0])} do ${prikaziDatum(datumi.at(-1))}` : '';
  return `${cijeli(redovi.length)} redova${period}. Zbir iznosa ${km(z.iznos)} KM, plaćeno ${km(z.placeno)} KM.`;
}

export const danaOd = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
export const dana = (n) => (n % 10 === 1 && n % 100 !== 11 ? `${n} dan` : `${n} dana`);

function preuzmi(ime, sadrzaj, tip) {
  const url = URL.createObjectURL(new Blob([sadrzaj], { type: tip }));
  const a = document.createElement('a');
  a.href = url;
  a.download = ime;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Datum i vrijeme do sekunde u imenu, da nova kopija nikad ne prepiše stariju.
const oznaka = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

// Sve što ide u kopiju, pročitano iz baze.
export async function ucitajZaKopiju(p) {
  const [redovi, f] = await Promise.all([p.ucitajTroskove(), p.ucitajFakture()]);
  return { redovi, fakture: f.fakture, kupci: f.kupci, artikli: f.artikli, postavkeFaktura: f.postavke };
}
export const zbirFaktura = (fakture) => zaokruzi(fakture.reduce((a, f) => a + (f.iznos || 0), 0));
// 1 faktura, 2 fakture, 5 faktura, 21 faktura
export const opisFaktura = (fakture) => { const n = fakture.length; return `${cijeli(n)} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'fakture' : 'faktura'}, zbir ${km(zbirFaktura(fakture))} KM`; };

// Jedan trošak i jedna faktura po liniji, pa se datoteka može i pročitati.
export function sadrzajKopije({ redovi, fakture = [], kupci = {}, artikli = {}, postavkeFaktura = {} }, sada = new Date()) {
  const sve = redovi.map(cistRed).sort(poRedu);
  const glava = JSON.stringify({ vrsta: VRSTA, verzija: 2, napravljeno: sada.toISOString(), redova: sve.length, zbir: zbirovi(sve), faktura: fakture.length, zbirFaktura: zbirFaktura(fakture), postavkeFaktura }, null, 2);
  const niz = (l) => (l.length ? `[\n${l.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]` : '[]');
  const sifre = (o) => niz(Object.entries(o).map(([id, x]) => ({ id, ...x })));
  const faktureRed = [...fakture].sort((a, b) => (a.godina - b.godina) || (a.broj - b.broj) || String(a.id).localeCompare(String(b.id)));
  return `${glava.slice(0, -2)},\n  "redovi": ${niz(sve)},\n  "fakture": ${niz(faktureRed)},\n  "kupci": ${sifre(kupci)},\n  "artikli": ${sifre(artikli)}\n}\n`;
}

/*
 * Folder za kopije. U Chrome-u i Edge-u na računaru vlasnik jednom izabere folder (npr. na USB-u ili Google Driveu),
 * preglednik ga zapamti i svaka sljedeća kopija se sama spremi tamo. Ostali preglednici i mobiteli to ne podržavaju,
 * pa kopija ide u Preuzimanja kao do sada.
 */
export const mozeFolder = () => typeof window.showDirectoryPicker === 'function' && window.isSecureContext;

function postavke(nacin, fn) {
  return new Promise((resolve, reject) => {
    const z = indexedDB.open('eko-farma-jezerac', 1);
    z.onupgradeneeded = () => z.result.createObjectStore('postavke');
    z.onerror = () => reject(z.error);
    z.onsuccess = () => {
      const db = z.result;
      const t = db.transaction('postavke', nacin);
      const r = fn(t.objectStore('postavke'));
      t.oncomplete = () => { db.close(); resolve(r.result); };
      t.onerror = () => { db.close(); reject(t.error); };
    };
  });
}
const zapamceniFolder = () => postavke('readonly', (s) => s.get('folderKopija')).catch(() => null);

export async function imeFoldera() {
  if (!mozeFolder()) return null;
  return (await zapamceniFolder())?.name ?? null;
}

// Izbor foldera (samo na klik). null ako je izbor otkazan.
export async function izaberiFolder() {
  let h;
  try {
    h = await window.showDirectoryPicker({ id: 'kopije-troskova', mode: 'readwrite', startIn: 'documents' });
  } catch (err) {
    if (err?.name === 'AbortError') return null;
    throw err;
  }
  await postavke('readwrite', (s) => s.put(h, 'folderKopija'));
  return h;
}

// Poziva se odmah na klik, prije učitavanja troškova (izbor foldera i dozvola traže klik).
// Vraća { folder } (null = Preuzimanja) ili { otkazano: true } ako vlasnik zatvori izbor foldera.
export async function folderZaKopiju({ pitaj = true } = {}) {
  if (!mozeFolder()) return { folder: null };
  let h = await zapamceniFolder();
  if (!h) {
    if (!pitaj) return { folder: null };
    h = await izaberiFolder().catch((err) => { console.warn(err); return undefined; });
    if (h === null) return { otkazano: true };
    return { folder: h || null };
  }
  try {
    const dozvola = { mode: 'readwrite' };
    if ((await h.queryPermission(dozvola)) === 'granted' || (await h.requestPermission(dozvola)) === 'granted') return { folder: h };
  } catch (err) { console.warn(err); }
  return { folder: null, bezDozvole: true };
}

// Spremi kopiju u folder ili, ako folder nije dostupan, u Preuzimanja.
export async function spremiKopiju(sve, folder, ime = 'crm-kopija') {
  const sada = new Date();
  const datoteka = `${ime}-${oznaka(sada)}.json`;
  const sadrzaj = sadrzajKopije(sve, sada);
  if (folder) {
    try {
      const f = await folder.getFileHandle(datoteka, { create: true });
      const w = await f.createWritable();
      await w.write(sadrzaj);
      await w.close();
      return { sada, datoteka, folder: folder.name };
    } catch (err) {
      console.warn('Folder za kopije nije dostupan, kopija ide u Preuzimanja', err);
    }
  }
  preuzmi(datoteka, sadrzaj, 'application/json');
  return { sada, datoteka, folder: null, greskaFoldera: !!folder };
}

export const porukaKopije = (k) => (k.folder ? `Kopija spremljena u folder „${k.folder}”` : `Kopija preuzeta u Preuzimanja${k.greskaFoldera ? ' (folder nije dostupan)' : ''}`);

// CSV za Excel s bosanskim postavkama: tačka-zarez između kolona, decimalni zarez, UTF-8 (č, ć, đ, š, ž).
export function preuzmiExcel(redovi) {
  const sve = redovi.map(cistRed).sort(poRedu);
  const vrijednost = (r, c) => (c.racun ? c.racun(r) : r[c.k]);
  const celija = (r, c) => {
    const v = vrijednost(r, c);
    if (c.tip === 'datum') return v ? v.split('-').reverse().join('.') : '';
    if (c.prikaz) return c.prikaz(v);
    const t = String(v ?? '');
    return /^[=+@]/.test(t) ? ` ${t}` : t;
  };
  const polje = (t) => (/[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  rasporedi(sve); // "Nije plaćeno" isto kao u tabeli
  const linije = [KOLONE.map((c) => c.naslov)];
  for (const r of sve) linije.push(KOLONE.map((c) => celija(r, c)));
  const zbir = (c) => zaokruzi(sve.reduce((t, r) => t + (vrijednost(r, c) ?? 0), 0));
  linije.push(KOLONE.map((c, i) => (i === 0 ? 'Ukupno' : c.zbir ? c.prikaz(zbir(c)) : '')));
  preuzmi(`finansije-${oznaka(new Date())}.csv`, `\uFEFF${linije.map((l) => l.map(polje).join(';')).join('\r\n')}\r\n`, 'text/csv;charset=utf-8');
}

function provjeriRed(r, i) {
  const greska = () => { throw new Error(`Red ${i + 1} u datoteci nije ispravan, datoteka je oštećena.`); };
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !ID.test(r.id)) greska();
  const o = { id: r.id };
  if (r.rb != null) { if (!Number.isFinite(r.rb)) greska(); o.rb = r.rb; }
  for (const k of POLJA) {
    const v = r[k] ?? null;
    if (v !== null) {
      if (BROJEVI.has(k) ? !Number.isFinite(v) : typeof v !== 'string') greska();
      if (k === 'datum' && !DATUM.test(v)) greska();
    }
    o[k] = v;
  }
  return o;
}

const ostecena = (sta) => { throw new Error(`${sta} u datoteci nije ispravna, datoteka je oštećena.`); };
const objekat = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

function provjeriFakture(d) {
  const losa = d.fakture.find((f) => !objekat(f) || !ID.test(f.id || '') || !DATUM.test(f.datum || '') || !Number.isFinite(f.iznos) || !Number.isInteger(Number(f.godina)) || !Array.isArray(f.stavke) || !f.stavke.every(objekat));
  if (losa) ostecena(`Faktura ${losa?.broj ?? '?'}/${losa?.godina ?? '?'}`);
  if (new Set(d.fakture.map((f) => f.id)).size !== d.fakture.length) throw new Error('Ista faktura je dvaput u datoteci, datoteka je oštećena.');
  if (d.fakture.length !== d.faktura || Math.abs(zbirFaktura(d.fakture) - d.zbirFaktura) > 0.005) throw new Error('Broj ili zbir faktura nije isti kao kad je kopija napravljena: datoteka je mijenjana ili oštećena.');
  const sifre = (niz) => {
    if (!Array.isArray(niz) || !niz.every((x) => objekat(x) && ID.test(x.id || ''))) ostecena('Lista kupaca ili artikala');
    return Object.fromEntries(niz.map(({ id, ...x }) => [id, x]));
  };
  return { fakture: d.fakture, kupci: sifre(d.kupci), artikli: sifre(d.artikli), postavkeFaktura: objekat(d.postavkeFaktura) ? d.postavkeFaktura : {} };
}

// Isti sadržaj bez obzira na redoslijed polja (Firestore ga ne čuva).
const slozeno = (v) => (Array.isArray(v) ? v.map(slozeno) : objekat(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, slozeno(v[k])])) : v);
const isto = (a, b) => JSON.stringify(slozeno(a)) === JSON.stringify(slozeno(b));

/*
 * Šta se iz kopije upisuje u fakture: samo ono što u CRM-u nedostaje ili je drugačije. Novije fakture ostaju, a faktura
 * koja je poslije kopije dobila fiskalni ili reklamirani račun (ili čeka kasu) ostaje kakva je: vraćanje bi je otključalo,
 * pa bi se ista mogla fiskalizovati dvaput.
 */
export function zaVracanje(k, trenutno) {
  const sada = new Map(trenutno.fakture.map((f) => [f.id, f]));
  const fakture = [];
  const obrisi = [];
  let zadrzane = 0;
  for (const f of k.fakture) {
    const t = sada.get(f.id);
    if (t && isto(t, f)) continue;
    if (t && ((t.fiskalni && !f.fiskalni) || (t.reklamirani && !f.reklamirani) || (t.nalog && !f.nalog && !f.fiskalni))) { zadrzane += 1; continue; }
    if (t && mjesecOd(t.datum) !== mjesecOd(f.datum)) obrisi.push({ id: t.id, mjesec: mjesecOd(t.datum) });
    fakture.push(f);
  }
  const razlicite = (iz, tr) => Object.fromEntries(Object.entries(iz).filter(([id, x]) => !isto(tr[id], x)));
  const ids = new Set(k.fakture.map((f) => f.id));
  return { fakture, obrisi, zadrzane, novije: trenutno.fakture.filter((f) => !ids.has(f.id)).length, kupci: razlicite(k.kupci, trenutno.kupci), artikli: razlicite(k.artikli, trenutno.artikli), postavke: k.postavkeFaktura };
}

/*
 * Čita rezervnu kopiju (ili izvoz iz Accessa, scripts/access-izvoz.ps1) i provjerava je prije vraćanja:
 * svaki red, da nema dvaput istog, i da su broj redova i zbirovi isti kao kad je kopija napravljena.
 */
export function procitajKopiju(tekst) {
  let d;
  try { d = JSON.parse(tekst); } catch { throw new Error('Ovo nije rezervna kopija CRM-a.'); }
  if (!d || !Array.isArray(d.redovi) || !(d.redovi.length || (Array.isArray(d.fakture) && d.fakture.length))) throw new Error('U ovoj datoteci nema stavki.');

  if (d.vrsta === VRSTA) {
    const redovi = d.redovi.map(provjeriRed);
    if (new Set(redovi.map((r) => r.id)).size !== redovi.length) throw new Error('Isti red je dvaput u datoteci, datoteka je oštećena.');
    const z = zbirovi(redovi);
    if (redovi.length !== d.redova || Math.abs(z.iznos - d.zbir?.iznos) > 0.005 || Math.abs(z.placeno - d.zbir?.placeno) > 0.005) {
      throw new Error('Broj redova ili zbirovi nisu isti kao kad je kopija napravljena: datoteka je mijenjana ili oštećena.');
    }
    return { izvor: 'kopija', napravljeno: d.napravljeno, redovi, ...(Array.isArray(d.fakture) ? provjeriFakture(d) : { fakture: null }) };
  }

  if ('izvezeno' in d) {
    const redovi = d.redovi.map((r, i) => provjeriRed({ ...r, id: `r${r.rb ?? i + 1}`, rb: r.rb ?? i + 1 }, i));
    return { izvor: 'access', napravljeno: d.izvezeno, redovi, fakture: null };
  }
  throw new Error('Ovo nije rezervna kopija CRM-a ni izvoz iz Accessa.');
}
