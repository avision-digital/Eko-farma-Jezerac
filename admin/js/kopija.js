/*
 * Rezervna kopija troškova.
 *
 * Firebase na besplatnom planu nema automatskih kopija, pa vlasnik preuzima datoteku sa svim troškovima
 * (admin, ili podsjetnik u CRM-u poslije 7 dana). Iz te datoteke CRM se vraća tačno kakav je bio:
 * isti redovi s istim oznakama. Verzija za Excel je ista tabela kao u CRM-u, da se podaci mogu otvoriti i bez stranice.
 */
import { POLJA } from './podaci.js';
import { KOLONE } from './kolone.js';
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

// Jedan trošak po liniji, pa se datoteka može i pročitati.
export function sadrzajKopije(redovi, sada = new Date()) {
  const sve = redovi.map(cistRed).sort(poRedu);
  const glava = JSON.stringify({ vrsta: VRSTA, verzija: 1, napravljeno: sada.toISOString(), redova: sve.length, zbir: zbirovi(sve) }, null, 2);
  return `${glava.slice(0, -2)},\n  "redovi": [\n${sve.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]\n}\n`;
}

export function preuzmiKopiju(redovi, ime = 'finansije-kopija') {
  const sada = new Date();
  preuzmi(`${ime}-${oznaka(sada)}.json`, sadrzajKopije(redovi, sada), 'application/json');
  return sada;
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
export async function spremiKopiju(redovi, folder, ime = 'finansije-kopija') {
  const sada = new Date();
  const datoteka = `${ime}-${oznaka(sada)}.json`;
  const sadrzaj = sadrzajKopije(redovi, sada);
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

/*
 * Čita rezervnu kopiju (ili izvoz iz Accessa, scripts/access-izvoz.ps1) i provjerava je prije vraćanja:
 * svaki red, da nema dvaput istog, i da su broj redova i zbirovi isti kao kad je kopija napravljena.
 */
export function procitajKopiju(tekst) {
  let d;
  try { d = JSON.parse(tekst); } catch { throw new Error('Ovo nije rezervna kopija finansija.'); }
  if (!d || !Array.isArray(d.redovi) || !d.redovi.length) throw new Error('U ovoj datoteci nema stavki.');

  if (d.vrsta === VRSTA) {
    const redovi = d.redovi.map(provjeriRed);
    if (new Set(redovi.map((r) => r.id)).size !== redovi.length) throw new Error('Isti red je dvaput u datoteci, datoteka je oštećena.');
    const z = zbirovi(redovi);
    if (redovi.length !== d.redova || Math.abs(z.iznos - d.zbir?.iznos) > 0.005 || Math.abs(z.placeno - d.zbir?.placeno) > 0.005) {
      throw new Error('Broj redova ili zbirovi nisu isti kao kad je kopija napravljena: datoteka je mijenjana ili oštećena.');
    }
    return { izvor: 'kopija', napravljeno: d.napravljeno, redovi };
  }

  if ('izvezeno' in d) {
    const redovi = d.redovi.map((r, i) => provjeriRed({ ...r, id: `r${r.rb ?? i + 1}`, rb: r.rb ?? i + 1 }, i));
    return { izvor: 'access', napravljeno: d.izvezeno, redovi };
  }
  throw new Error('Ovo nije rezervna kopija finansija ni izvoz iz Accessa.');
}
