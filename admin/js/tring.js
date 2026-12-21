/*
 * Veza s Tring fiskalnom kasom (Tring FP1 C) preko programa Tring Fiscal Server (TFS) na vlasnikovom računaru.
 *
 * Nalozi su XML iz Tringovog uputstva za programere (v3.0.1). TFS ih prima na dva načina, oba podržana ovdje:
 *  - "direktno": HTTP POST na http://localhost:8085/<komanda>. Radi samo ako je u TFS-u uključeno KoristitiCORS,
 *    jer inače preglednik ne smije pročitati odgovor kase.
 *  - "folder": XML datoteka <komanda>.<broj>.xml u folder koji TFS skenira (zadano C:\Tring\xml), a odgovor
 *    stiže pod istim imenom u podfolder "odgovori". Folder se izabere jednom (Chrome/Edge), pa se pamti.
 *
 * Najvažnije pravilo: nalog koji je možda odštampan nikad se ne šalje ponovo sam od sebe. Greške su zato tri vrste:
 *  - NijePoslano: kasa nalog sigurno nije dobila (ništa nije odštampano), može se probati ponovo.
 *  - GreskaKase: kasa je odgovorila greškom (npr. nema papira), račun nije izdat.
 *  - NepoznatIshod: nalog je otišao, a odgovor nije stigao. Prije ponavljanja treba pogledati traku na kasi.
 */

export class NijePoslano extends Error {}
export class GreskaKase extends Error {}
export class NepoznatIshod extends Error {}

export const ZADANA_ADRESA = 'http://localhost:8085';
const CEKANJE_MS = 45000; // TFS čeka uređaj do 30 s (KomandTimeOut), pa još malo za štampu.
const NS = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const br = (n, dec = 2) => String(Math.round(Number(n || 0) * 10 ** dec) / 10 ** dec);

export const KOMANDE = {
  racun: 'stampatifiskalniracun',
  reklamirani: 'stampatireklamiraniracun',
  duplikat: 'stampatiduplikatfiskalnogracuna',
  dnevni: 'stampatidnevniizvjestaj',
  periodicni: 'stampatiperiodicniizvjestaj',
  presjek: 'stampatipresjekstanja',
  unosNovca: 'unosnovca',
};

// Način plaćanja iz fakture -> oznaka u Tringu.
export const PLACANJA = { Gotovina: 'Gotovina', Virman: 'Virman', Kartica: 'Kartica', 'Ček': 'Cek' };

// Broj zahtjeva: jedinstven za svaki nalog, služi i u imenu datoteke.
export const noviBrojZahtjeva = () => Math.floor(Date.now() / 100) % 1e9;

// Kupac ide na račun samo ako ima ispravan ID broj (13 cifara) i naziv; inače račun ide bez kupca.
export function ispravanKupac(k) {
  return !!k && /^\d{13}$/.test(String(k.idBroj || '').trim()) && !!String(k.naziv || '').trim();
}

// Jedinica mjere u kasi ima najviše 2 znaka (kom -> KO, kg -> KG).
export const jmKase = (jm) => String(jm || '').trim().slice(0, 2).toUpperCase();

function kupacXml(k) {
  if (!ispravanKupac(k)) return '';
  const pb = String(k.postanskiBroj || '').trim();
  return `<Kupac><IDbroj>${esc(String(k.idBroj).trim())}</IDbroj>${k.pdvBroj ? `<PDVbroj>${esc(k.pdvBroj)}</PDVbroj>` : ''}`
    + `<Naziv>${esc(String(k.naziv).trim().slice(0, 44))}</Naziv><Adresa>${esc(String(k.adresa || '').trim().slice(0, 44))}</Adresa>`
    + `${/^\d{5}$/.test(pb) ? `<PostanskiBroj>${pb}</PostanskiBroj>` : ''}<Grad>${esc(String(k.mjesto || '').trim().slice(0, 39))}</Grad></Kupac>`;
}

/*
 * Fiskalni (vrsta 0) ili reklamirani (vrsta 2) račun.
 * stavke: [{ sifra, naziv, jm, cijena, kol, rabat }], stopa: 'A' za obveznika van PDV-a.
 * brojRacuna: kod reklamiranog broj fiskalnog računa koji se reklamira.
 */
export function racunXml({ brojZahtjeva, reklamirani = false, kupac, stavke, placanje = 'Gotovina', stopa = 'A', brojRacuna = '', napomena = '' }) {
  const s = stavke.map((x) => `<RacunStavka><artikal><Sifra>${esc(x.sifra)}</Sifra><Naziv>${esc(String(x.naziv).trim().slice(0, 96))}</Naziv>`
    + `${jmKase(x.jm) ? `<JM>${esc(jmKase(x.jm))}</JM>` : '<JM />'}<Cijena>${br(x.cijena)}</Cijena><Stopa>${esc(stopa)}</Stopa></artikal>`
    + `<Kolicina>${br(x.kol, 3)}</Kolicina><Rabat>${br(x.rabat)}</Rabat></RacunStavka>`).join('');
  return `<?xml version="1.0" encoding="utf-8"?><RacunZahtjev ${NS}><BrojZahtjeva>${brojZahtjeva}</BrojZahtjeva>`
    + `<VrstaZahtjeva>${reklamirani ? 2 : 0}</VrstaZahtjeva><NoviObjekat><Datum>0001-01-01T00:00:00</Datum>${kupacXml(kupac)}`
    + `<StavkeRacuna>${s}</StavkeRacuna><VrstePlacanja><VrstaPlacanja><Oznaka>${PLACANJA[placanje] || 'Gotovina'}</Oznaka><Iznos>0</Iznos></VrstaPlacanja></VrstePlacanja>`
    + `<BrojRacuna>${esc(brojRacuna)}</BrojRacuna>${napomena ? `<Napomena>${esc(String(napomena).slice(0, 200))}</Napomena>` : ''}</NoviObjekat></RacunZahtjev>`;
}

export function zahtjevXml(brojZahtjeva, vrsta, parametri = {}) {
  const p = Object.entries(parametri).map(([k, v]) => `<Parametar><Naziv>${esc(k)}</Naziv><Vrijednost>${esc(v)}</Vrijednost></Parametar>`).join('');
  return `<?xml version="1.0" encoding="utf-8"?><Zahtjev ${NS}><BrojZahtjeva>${brojZahtjeva}</BrojZahtjeva><VrstaZahtjeva>${vrsta}</VrstaZahtjeva>${p ? `<Parametri>${p}</Parametri>` : '<Parametri />'}</Zahtjev>`;
}

export const unosNovcaXml = (brojZahtjeva, iznos) => `<?xml version="1.0" encoding="utf-8"?><RacunZahtjev ${NS}><BrojZahtjeva>${brojZahtjeva}</BrojZahtjeva>`
  + `<VrstaZahtjeva>7</VrstaZahtjeva><NoviObjekat><Oznaka>Gotovina</Oznaka><Iznos>${br(iznos)}</Iznos></NoviObjekat></RacunZahtjev>`;

// Datum za periodični izvještaj: "1.12.2026 00:00:00"
export const datumKase = (iso, kraj = false) => { const [y, m, d] = iso.split('-').map(Number); return `${d}.${m}.${y} ${kraj ? '23:59:59' : '00:00:00'}`; };

const GRESKE = {
  ERROR_FISCAL_INSUFFICIENT_MONEY: 'u kasi nema dovoljno gotovine',
  PRINTER_ERR_NO_PAPAER: 'u kasi nema papira',
  PRINTER_ERR_SENSOR_OPEN: 'poklopac kase je otvoren',
  PRINTER_ERR_COOLING_DOWN: 'štampač kase se hladi, pokušajte za minut',
  ERROR_FISCAL_FORBIDEN_PERIOD: 'kasa je u zabranjenom periodu, prvo uradite dnevni izvještaj',
  ERROR_FISCAL_SAME_Z_REPORT_DATETIME: 'dnevni izvještaj je već urađen u ovoj minuti',
  ERROR_FISCAL_INVALID_ITEM_TAX: 'poreska oznaka artikla nije ispravna za ovu kasu (Postavke, poreska oznaka)',
  ERROR_FISCAL_TAX_UNDEFINED: 'poreska oznaka nije programirana u kasi (Postavke, poreska oznaka)',
  ERROR_FISCAL_TRANSFER_COMMAND_TIMEOUT: 'kasa nije odgovorila na vrijeme',
  COMPORT_TIMEOUT: 'kasa nije odgovorila (provjerite kabl i da li je upaljena)',
};

// Odgovor kase (KasaOdgovor) -> { ok, polja: { BrojFiskalnogRacuna: ..., ... }, greska }
export function procitajOdgovor(tekst) {
  const doc = new DOMParser().parseFromString(String(tekst || '').replace(/^\uFEFF/, ''), 'application/xml');
  const korijen = doc.documentElement;
  if (!korijen || korijen.nodeName !== 'KasaOdgovor' || doc.getElementsByTagName('parsererror').length) return { ok: false, polja: {}, greska: 'kasa je vratila neispravan odgovor' };
  const polja = {};
  const poruke = [];
  for (const o of korijen.getElementsByTagName('Odgovor')) {
    const naziv = o.getElementsByTagName('Naziv')[0]?.textContent.trim() || '';
    const vr = o.getElementsByTagName('Vrijednost')[0]?.textContent.trim() || '';
    polja[naziv] = vr;
    if (vr) poruke.push(vr); else if (naziv && naziv !== 'OK') poruke.push(naziv);
  }
  const ok = korijen.getElementsByTagName('VrstaOdgovora')[0]?.textContent.trim() === 'OK';
  const greska = ok ? null : (poruke.map((p) => GRESKE[p] || p).join(', ') || 'kasa je javila grešku');
  return { ok, polja, greska };
}

/* ---------- Folder koji TFS skenira (File System Access API, pamti se u IndexedDB) ---------- */

const IDB = 'crm-kasa';
function idb(nacin, vrijednost) {
  return new Promise((resolve, reject) => {
    const zahtjev = indexedDB.open(IDB, 1);
    zahtjev.onupgradeneeded = () => zahtjev.result.createObjectStore('k');
    zahtjev.onerror = () => reject(zahtjev.error);
    zahtjev.onsuccess = () => {
      const tx = zahtjev.result.transaction('k', nacin === 'citaj' ? 'readonly' : 'readwrite');
      const st = tx.objectStore('k');
      const r = nacin === 'citaj' ? st.get('folder') : st.put(vrijednost, 'folder');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    };
  });
}
export const folderPodrzan = () => typeof window.showDirectoryPicker === 'function';
export async function izaberiFolder() {
  const h = await window.showDirectoryPicker({ id: 'tring', mode: 'readwrite' });
  await idb('pisi', h);
  return h;
}
export async function spremljeniFolder() { try { return (await idb('citaj')) || null; } catch { return null; } }

/* ---------- Slanje naloga ---------- */

export function napraviKasu(postavke) {
  const nacin = () => postavke().nacin || 'direktno';
  const adresa = () => String(postavke().adresa || ZADANA_ADRESA).replace(/\/+$/, '');
  const cekanje = () => Number(postavke().cekanjeMs) || CEKANJE_MS;
  let folder = null;

  // Mora se pozvati odmah na klik (prije drugih čekanja): preglednik traži dozvolu za folder samo tada.
  async function pripremi() {
    if (nacin() !== 'folder') return;
    folder ||= await spremljeniFolder();
    if (!folder) throw new NijePoslano('Folder Tring servera nije izabran (Fakture, Kasa, Veza s kasom).');
    let dozvola = await folder.queryPermission({ mode: 'readwrite' });
    if (dozvola !== 'granted') dozvola = await folder.requestPermission({ mode: 'readwrite' });
    if (dozvola !== 'granted') throw new NijePoslano('Preglednik nema dozvolu za folder Tring servera.');
  }

  async function ping() {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(`${adresa()}/`, { cache: 'no-store', signal: ctrl.signal });
      return await r.text();
    } catch {
      throw new NijePoslano(`Tring server nije dostupan na ${adresa()}. Provjerite da li je upaljen i da li je u njegovim postavkama uključeno KoristitiCORS.`);
    } finally { clearTimeout(t); }
  }

  async function direktno(komanda, xml) {
    await ping(); // ako ovo ne prođe, nalog sigurno nije poslan
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), cekanje());
    try {
      const r = await fetch(`${adresa()}/${komanda}`, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8' }, body: xml, cache: 'no-store', signal: ctrl.signal });
      return await r.text();
    } catch {
      throw new NepoznatIshod('Nalog je poslan, ali odgovor kase nije stigao.');
    } finally { clearTimeout(t); }
  }

  async function prekoFoldera(komanda, xml, brojZahtjeva) {
    const ime = `${komanda}.${brojZahtjeva}.xml`;
    let odgovori;
    try {
      odgovori = await folder.getDirectoryHandle('odgovori', { create: true });
      const fh = await folder.getFileHandle(ime, { create: true });
      const w = await fh.createWritable();
      await w.write(new Blob([xml], { type: 'text/xml' }));
      await w.close();
    } catch (e) {
      throw new NijePoslano(`Nalog nije upisan u folder Tring servera (${e.message}).`);
    }
    const kraj = Date.now() + cekanje();
    while (Date.now() < kraj) {
      await sleep(400);
      for (const n of [ime, ime.replace(/\.xml$/, '')]) {
        try {
          const tekst = await (await (await odgovori.getFileHandle(n)).getFile()).text();
          if (tekst.includes('</KasaOdgovor>')) { odgovori.removeEntry(n).catch(() => {}); return tekst; }
        } catch { /* odgovor još nije stigao */ }
      }
    }
    // Nalog još u folderu: TFS ga nije ni preuzeo, pa se može sigurno ukloniti.
    let jos = true;
    try { await folder.getFileHandle(ime); } catch { jos = false; }
    if (jos) {
      try { await folder.removeEntry(ime); } catch { /* svejedno */ }
      throw new NijePoslano('Tring server nije preuzeo nalog: provjerite da li je upaljen i da li skenira ovaj folder.');
    }
    throw new NepoznatIshod('Kasa je preuzela nalog, ali odgovor nije stigao.');
  }

  // Šalje nalog i vraća pročitan odgovor; greške su NijePoslano, GreskaKase ili NepoznatIshod.
  async function posalji(komanda, xml, brojZahtjeva) {
    const tekst = nacin() === 'folder' ? await prekoFoldera(komanda, xml, brojZahtjeva) : await direktno(komanda, xml);
    const o = procitajOdgovor(tekst);
    if (!o.ok) throw new GreskaKase(`Kasa: ${o.greska}.`);
    return o;
  }

  // Provjera veze bez štampanja: TFS na praznu adresu odgovori "Nema komande".
  async function provjeri() {
    if (nacin() === 'folder') {
      await pripremi();
      await folder.getDirectoryHandle('odgovori', { create: true });
      return `Folder „${folder.name}” je dostupan. Da li ga Tring server skenira, vidi se tek po prvom nalogu.`;
    }
    const t = await ping();
    if (!t.includes('KasaOdgovor')) throw new NijePoslano(`Na ${adresa()} se ne javlja Tring server.`);
    return `Tring server na ${adresa()} je dostupan.`;
  }

  // Kad odgovor nije stigao na vrijeme: kod foldera se može pročitati i kasnije (null ako ga još nema).
  async function provjeriOdgovor(n) {
    if (!n || n.nacin !== 'folder' || nacin() !== 'folder') throw new NijePoslano('Kod direktne veze kasnije provjere nema: pogledajte traku na kasi.');
    const odgovori = await folder.getDirectoryHandle('odgovori', { create: true });
    const ime = `${n.komanda}.${n.brojZahtjeva}.xml`;
    for (const x of [ime, ime.replace(/\.xml$/, '')]) {
      try {
        const o = procitajOdgovor(await (await (await odgovori.getFileHandle(x)).getFile()).text());
        if (!o.ok) throw new GreskaKase(`Kasa: ${o.greska}.`);
        return o;
      } catch (e) { if (e instanceof GreskaKase) throw e; }
    }
    return null;
  }

  return { pripremi, posalji, provjeri, provjeriOdgovor, nacin, adresa, folderIme: async () => (folder ||= await spremljeniFolder())?.name || '', postaviFolder: (h) => { folder = h; } };
}
