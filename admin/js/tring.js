/*
 * Veza s Tring fiskalnom kasom (Tring FP1 C) preko programa Tring Fiscal Server (TFS) na vlasnikovom računaru.
 *
 * Tri načina slanja:
 *  - "access" (zadano): isto kao vlasnikov Access program. XML u Tremol formatu ide u C:\tremol\in\<broj>.xml, a odgovor
 *    stiže u C:\tremol\ok\<broj>.out. U TFS-u se ništa ne mijenja, pa Access i CRM mogu raditi uporedo.
 *  - "direktno": HTTP POST na http://localhost:8085/<komanda> (Tringov XML iz uputstva v3.0.1). Radi samo ako je u TFS-u
 *    uključeno KoristitiCORS, jer inače preglednik ne smije pročitati odgovor kase.
 *  - "folder": Tringov XML <komanda>.<broj>.xml u folder koji TFS skenira (zadano C:\Tring\xml), odgovor pod istim imenom
 *    u podfolderu "odgovori". Traži da se u TFS-u vrsta komandi vrati na Tring, a tada Access više ne štampa.
 * Folder se izabere jednom (Chrome/Edge na računaru), pa se pamti.
 *
 * Najvažnije pravilo: nalog koji je možda odštampan nikad se ne šalje ponovo sam od sebe. Greške su zato tri vrste:
 *  - NijePoslano: kasa nalog sigurno nije dobila (ništa nije odštampano), može se probati ponovo.
 *  - GreskaKase: kasa je odgovorila greškom (npr. nema papira), račun nije izdat.
 *  - NepoznatIshod: nalog je otišao, a odgovor nije stigao ili nije jasan. Prije ponavljanja treba pogledati traku na kasi.
 */

export class NijePoslano extends Error {}
export class GreskaKase extends Error {}
export class NepoznatIshod extends Error {}

export const ZADANI_NACIN = 'access';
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

/* ---------- Kao Access: Tremol format (modul "fiskalni" u Fakture.mdb) ---------- */

const SLOVA = { š: 's', đ: 'd', č: 'c', ć: 'c', ž: 'z', Š: 'S', Đ: 'D', Č: 'C', Ć: 'C', Ž: 'Z' };
// Kao ocististring u Accessu: bez kvačica i znakova koji smetaju kasi.
export const tekstKase = (x) => String(x ?? '').replace(/["%<>\s]/g, ' ').replace(/[&/]/g, '_').replace(/,/g, '.')
  .replace(/[šđčćžŠĐČĆŽ]/g, (c) => SLOVA[c]).replace(/[^\x20-\x7e]/g, '_').trim();
// Access kasi šalje cijenu odsječenu na 2 decimale (0,2137 -> 0,21), Tringov format zaokruženu.
export const cijenaKase = (cijena, nacin) => { const f = Number((Number(cijena || 0) * 100).toPrecision(12)); return (nacin === 'access' ? Math.floor(f) : Math.round(f)) / 100; };
// Uz ID broj Access traži i adresu i mjesto kupca. Vraća šta fali ('' ako je sve tu ili kupac ne ide na račun).
export function faliKupcu(k) {
  if (!ispravanKupac(k)) return '';
  return [['adresa', 'adresa'], ['mjesto', 'mjesto']].filter(([x]) => !String(k[x] || '').trim()).map(([, n]) => n).join(' i ');
}

const zaok = (n) => Math.round(Number((n * 100).toPrecision(12))) / 100;
const atr = (o) => Object.entries(o).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => ` ${k}="${String(v).replace(/[&<"]/g, ' ')}"`).join('');
const tremol = (a, tijelo = []) => ['<?xml version="1.0" encoding="utf-8" ?>', ...(tijelo.length ? [`<TremolFpServer${atr(a)}>`, ...tijelo, '</TremolFpServer>'] : [`<TremolFpServer${atr(a)} />`]), ''].join('\r\n');

function tremolRacun({ reklamirani, kupac: k, stavke, placanje = 'Gotovina', stopa = 'A', brojRacuna = '' }) {
  const firma = ispravanKupac(k) ? {
    CompanyID: String(k.idBroj).trim(), CompanyName: tekstKase(k.naziv), CompanyCity: tekstKase(k.mjesto), CompanyHQ: tekstKase(k.mjesto), CompanyAddress: tekstKase(k.adresa),
  } : {};
  let iznos = 0;
  const redovi = stavke.map((s) => {
    const cijena = cijenaKase(s.cijena, 'access');
    const bruto = zaok(cijena * s.kol);
    iznos += bruto - zaok((bruto * (s.rabat || 0)) / 100);
    return `<Item${atr({ Description: tekstKase(s.naziv).slice(0, 20).trim(), Department: 1, Discount: s.rabat > 0 ? `${br(s.rabat)}%` : null, Quantity: br(s.kol, 3), Price: br(cijena), VatInfo: stopa === 'E' ? 2 : 1 })} />`;
  });
  if (placanje !== 'Gotovina' && !reklamirani) redovi.push(`<Payment${atr({ Type: PLACANJA[placanje] || placanje, Amount: br(iznos) })} />`);
  return tremol(reklamirani ? { Command: 'Refund', RefundReceipt: brojRacuna, ...firma } : { Command: 'Receipt', ...firma }, redovi);
}

// Nalog po vrsti: sadržaj datoteke koju bi napravio i Access.
export const TREMOL = {
  racun: (p) => tremolRacun({ ...p, reklamirani: false }),
  reklamirani: (p) => tremolRacun({ ...p, reklamirani: true }),
  duplikat: (p) => tremol({ Command: 'PrintDuplicate', Type: p.reklamirani ? 1 : 0, Document: p.broj }),
  dnevni: () => tremol({ Command: 'Report', Type: 'DailyZ' }),
  poArtiklima: () => tremol({ Command: 'Report', Type: 'ItemZ' }),
  presjek: () => tremol({ Command: 'Report', Type: 'DailyX' }),
  periodicni: (p) => tremol({ Command: 'Report', Type: 'Date', Start: p.od, End: p.do }),
  unosNovca: (p) => tremol({ Command: 'CashIn' }, [`<Cash${atr({ Amount: br(p.iznos) })} />`]),
};

// Isti nalozi u Tringovom formatu (načini "direktno" i "folder").
const TRING = {
  racun: (bz, p) => racunXml({ ...p, brojZahtjeva: bz, reklamirani: false }),
  reklamirani: (bz, p) => racunXml({ ...p, brojZahtjeva: bz, reklamirani: true }),
  duplikat: (bz, p) => zahtjevXml(bz, 3, { BrojRacuna: p.broj }),
  dnevni: (bz) => zahtjevXml(bz, 4),
  presjek: (bz) => zahtjevXml(bz, 3),
  periodicni: (bz, p) => zahtjevXml(bz, 5, { odDatuma: datumKase(p.od), doDatuma: datumKase(p.do, true) }),
  unosNovca: (bz, p) => unosNovcaXml(bz, p.iznos),
};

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

// TFS odgovor na Tremol komande može biti i UTF-16 (utf16tremol.dat u njegovom folderu).
export function dekodiraj(bajti) {
  const b = new Uint8Array(bajti);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if ((b[0] === 0xff && b[1] === 0xfe) || (b.length > 3 && b[1] === 0 && b[3] === 0)) return new TextDecoder('utf-16le').decode(b);
  return new TextDecoder('utf-8').decode(b);
}

/*
 * Odgovor na Tremol komandu, po istim pravilima kao Access: račun je izdat ako ima ReceiptNumber="broj",
 * a reklamirani ako piše OPOS_SUCCESS. Sve što nije jasan uspjeh ni jasna greška je NepoznatIshod.
 */
export function procitajTremol(tekst, vrsta, kada = new Date()) {
  const t = String(tekst || '').replace(/^\uFEFF/, '');
  const broj = t.match(/ReceiptNumber\s*=\s*["']?\s*0*(\d+)/i)?.[1] || '';
  const uspjeh = /OPOS_SUCCESS/i.test(t);
  const kod = Object.keys(GRESKE).find((k) => t.includes(k));
  const jeGreska = !uspjeh && (!!kod || /OPOS_E|error|greška|greska|exception/i.test(t.replace(/[\w:.-]+\s*=\s*["'](0*|ok|false)["']/gi, '')));
  const kratko = t.replace(/<\?xml[^>]*>/i, '').replace(/\s+/g, ' ').trim().slice(0, 220);
  const pd = (n) => String(n).padStart(2, '0');
  const polja = { BrojFiskalnogRacuna: broj, DatumFiskalnogRacuna: `${pd(kada.getDate())}.${pd(kada.getMonth() + 1)}.${kada.getFullYear()}.`, VrijemeFiskalnogRacuna: `${pd(kada.getHours())}:${pd(kada.getMinutes())}` };
  if (jeGreska && !broj) throw new GreskaKase(`Kasa: ${GRESKE[kod] || kratko || 'javila je grešku'}.`);
  if (vrsta === 'racun' ? broj && !jeGreska : vrsta === 'reklamirani' ? uspjeh || (broj && !jeGreska) : kratko && !jeGreska) return { ok: true, polja, greska: null };
  if (vrsta === 'racun' && uspjeh) throw new NepoznatIshod('Kasa je javila da je račun izdat, ali bez broja.');
  throw new NepoznatIshod(kratko ? `Kasa je odgovorila, ali odgovor nije jasan (${kratko}).` : 'Kasa je vratila prazan odgovor.');
}

/* ---------- Folder koji TFS skenira (File System Access API, pamti se u IndexedDB) ---------- */

const IDB = 'crm-kasa';
function idb(nacin, kljuc, vrijednost) {
  return new Promise((resolve, reject) => {
    const zahtjev = indexedDB.open(IDB, 1);
    zahtjev.onupgradeneeded = () => zahtjev.result.createObjectStore('k');
    zahtjev.onerror = () => reject(zahtjev.error);
    zahtjev.onsuccess = () => {
      const tx = zahtjev.result.transaction('k', nacin === 'citaj' ? 'readonly' : 'readwrite');
      const st = tx.objectStore('k');
      const r = nacin === 'citaj' ? st.get(kljuc) : st.put(vrijednost, kljuc);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    };
  });
}
export const folderPodrzan = () => typeof window.showDirectoryPicker === 'function';
// Podfolderi koje TFS koristi kad radi s Accessom.
const accessFolderi = async (h) => { try { return { ulaz: await h.getDirectoryHandle('in'), izlaz: await h.getDirectoryHandle('ok') }; } catch { return null; } };
const PORUKA_FOLDER = (ime) => `U folderu „${ime}” nema foldera „in” i „ok”. Izaberite C:\\tremol, isti folder preko kojeg štampa i Access.`;

// nacin: 'access' ili 'folder' (svaki pamti svoj folder)
export async function izaberiFolder(nacin) {
  const h = await window.showDirectoryPicker({ id: nacin === 'access' ? 'tremol' : 'tring', mode: 'readwrite' });
  if (nacin === 'access' && !(await accessFolderi(h))) throw new Error(PORUKA_FOLDER(h.name));
  await idb('pisi', nacin, h);
  return h;
}
export async function spremljeniFolder(nacin) { try { return (await idb('citaj', nacin)) || null; } catch { return null; } }

/*
 * Upis naloga u folder koji TFS skenira. TFS obrađuje sve datoteke koje tamo nađe, pa se nalog prvo napiše sa strane
 * i tek gotov premjesti: tako ne može vidjeti ni praznu datoteku ni privremenu koju preglednik pravi dok piše.
 * Ako preglednik ne zna premještati, piše se direktno (kao Access; TFS prije obrade i sam malo sačeka).
 */
async function upisiNalog(sastrane, ulaz, ime, xml) {
  const pisi = async (dir, naziv) => {
    const fh = await dir.getFileHandle(naziv, { create: true });
    const w = await fh.createWritable();
    await w.write(new Blob([xml], { type: 'text/xml' }));
    await w.close();
    return fh;
  };
  if (sastrane && typeof window.FileSystemFileHandle?.prototype.move === 'function') {
    const tmp = `crm-${ime}.tmp`;
    const fh = await pisi(sastrane, tmp);
    try { await fh.move(ulaz, ime); return; } catch (e) {
      // Ako privremene datoteke više nema, premještanje je ipak uspjelo: ne smije se slati još jednom.
      try { await sastrane.getFileHandle(tmp); } catch { return; }
      await sastrane.removeEntry(tmp).catch(() => {});
      // Premještanje u .xml preglednik svaki put pita ("ova vrsta datoteke može biti opasna"). Ako se to odbije, nalog se
      // ne smije poslati drugim putem: račun bi izašao iako je korisnik rekao ne.
      if (e.name !== 'NotSupportedError') throw new NijePoslano('Nalog nije poslan na kasu jer preglednik nije sačuvao datoteku. Kad pita za datoteku .xml, izaberite Sačuvaj, pa pokušajte ponovo.');
      console.warn('Premještanje naloga nije podržano, piše se direktno', e);
    }
  }
  await pisi(ulaz, ime);
}

/* ---------- Slanje naloga ---------- */

export function napraviKasu(postavke) {
  const nacin = () => postavke().nacin || ZADANI_NACIN;
  const adresa = () => String(postavke().adresa || ZADANA_ADRESA).replace(/\/+$/, '');
  const cekanje = () => Number(postavke().cekanjeMs) || CEKANJE_MS;
  const folderi = {}; // po načinu: { h, ulaz, izlaz, sastrane }

  // Mora se pozvati odmah na klik (prije drugih čekanja): preglednik traži dozvolu za folder samo tada.
  async function pripremi() {
    const n = nacin();
    if (n === 'direktno') return;
    const f = (folderi[n] ||= {});
    f.h ||= await spremljeniFolder(n);
    if (!f.h) throw new NijePoslano(`Folder ${n === 'access' ? 'C:\\tremol' : 'Tring servera'} nije izabran (Fakture, Kasa, Veza s kasom).`);
    let dozvola = await f.h.queryPermission({ mode: 'readwrite' });
    if (dozvola !== 'granted') dozvola = await f.h.requestPermission({ mode: 'readwrite' });
    if (dozvola !== 'granted') throw new NijePoslano('Preglednik nema dozvolu za folder kase.');
    if (n === 'access') {
      const p = await accessFolderi(f.h);
      if (!p) throw new NijePoslano(PORUKA_FOLDER(f.h.name));
      Object.assign(f, p, { sastrane: f.h });
    } else Object.assign(f, { ulaz: f.h, izlaz: await f.h.getDirectoryHandle('odgovori', { create: true }) });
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

  const imeNaloga = (n, komanda, bz) => (n === 'access' ? String(bz).padStart(9, '0') : `${komanda}.${bz}`);

  // Odgovor na nalog, ili null ako ga još nema (ili se još piše).
  async function odgovorIzFoldera(f, n, ime) {
    for (const naziv of n === 'access' ? [`${ime}.out`] : [`${ime}.xml`, ime]) {
      try {
        const fh = await f.izlaz.getFileHandle(naziv);
        const d = await fh.getFile();
        if (n === 'access') {
          if (!d.size) continue;
          await sleep(250); // kao Access: kratka pauza da se datoteka dopiše
          const d2 = await fh.getFile();
          if (d2.size !== d.size) continue;
          return { tekst: dekodiraj(await d2.arrayBuffer()), kada: new Date(d2.lastModified) };
        }
        const tekst = await d.text();
        if (tekst.includes('</KasaOdgovor>')) { f.izlaz.removeEntry(naziv).catch(() => {}); return { tekst }; }
      } catch { /* odgovor još nije stigao */ }
    }
    return null;
  }

  async function prekoFoldera(n, komanda, xml, bz) {
    const f = folderi[n];
    const ime = imeNaloga(n, komanda, bz);
    try { await upisiNalog(f.sastrane, f.ulaz, `${ime}.xml`, xml); } catch (e) {
      try { await f.ulaz.removeEntry(`${ime}.xml`); } catch { /* nije ni nastala */ }
      if (e instanceof NijePoslano) throw e;
      throw new NijePoslano(`Nalog nije upisan u folder kase (${e.message}).`);
    }
    const kraj = Date.now() + cekanje();
    while (Date.now() < kraj) {
      await sleep(300);
      const o = await odgovorIzFoldera(f, n, ime);
      if (o) return o;
    }
    // Nalog još stoji u folderu: TFS ga nije preuzeo. Ukloni se da ga ne odštampa kasnije, kad se TFS upali.
    let uklonjen = false;
    try { await f.ulaz.removeEntry(`${ime}.xml`); uklonjen = true; } catch { /* TFS ga je već preuzeo ili ga upravo čita */ }
    if (uklonjen) {
      await sleep(Math.min(2500, cekanje()));
      const o = await odgovorIzFoldera(f, n, ime);
      if (o) return o;
      throw new NijePoslano('Tring server nije preuzeo nalog: provjerite da li je upaljen.');
    }
    throw new NepoznatIshod('Kasa je preuzela nalog, ali odgovor nije stigao.');
  }

  async function posaljiJedan(vrsta, podaci, bz) {
    const n = nacin();
    if (n === 'access') {
      const o = await prekoFoldera(n, '', TREMOL[vrsta](podaci), bz);
      return procitajTremol(o.tekst, vrsta, o.kada);
    }
    const xml = TRING[vrsta](bz, podaci);
    const o = procitajOdgovor(n === 'folder' ? (await prekoFoldera(n, KOMANDE[vrsta], xml, bz)).tekst : await direktno(KOMANDE[vrsta], xml));
    if (!o.ok) throw new GreskaKase(`Kasa: ${o.greska}.`);
    return o;
  }

  /*
   * Šalje nalog i vraća pročitan odgovor; greške su NijePoslano, GreskaKase ili NepoznatIshod.
   * vrsta je ključ iz KOMANDE, podaci zavise od vrste (vidi TRING i TREMOL).
   */
  async function posalji(vrsta, podaci, bz) {
    if (vrsta !== 'dnevni' || nacin() !== 'access') return posaljiJedan(vrsta, podaci, bz);
    // "Zaključi kasu" u Accessu su dva izvještaja: dnevni (DailyZ), pa poslije 4 s po artiklima (ItemZ).
    let o = null;
    let nejasno = null;
    try { o = await posaljiJedan('dnevni', podaci, bz); } catch (e) { if (!(e instanceof NepoznatIshod)) throw e; nejasno = e; }
    await sleep(Math.min(4000, cekanje()));
    try { await posaljiJedan('poArtiklima', podaci, noviBrojZahtjeva()); } catch (e) { if (o) o.upozorenje = `Kasa je zaključena, ali izvještaj po artiklima nije potvrđen. ${e.message}`; }
    if (nejasno) throw nejasno;
    return o;
  }

  // Provjera veze bez štampanja: TFS na praznu adresu odgovori "Nema komande".
  async function provjeri() {
    const n = nacin();
    if (n !== 'direktno') {
      await pripremi();
      const f = folderi[n];
      if (n === 'folder') return `Folder „${f.h.name}” je dostupan. Da li ga Tring server skenira, vidi se tek po prvom nalogu.`;
      // Proba upisa samo u folder odgovora, koji TFS ne čita: ništa se ne štampa.
      try { await upisiNalog(f.sastrane, f.izlaz, 'crm-proba.txt', 'proba'); await f.izlaz.removeEntry('crm-proba.txt'); } catch (e) { throw new NijePoslano(`U folder „${f.h.name}” se ne može pisati (${e.message}).`); }
      let stari = 0;
      for await (const [ime, fh] of f.ulaz.entries()) if (fh.kind === 'file' && /\.xml$/i.test(ime) && Date.now() - (await fh.getFile()).lastModified > 60000) stari += 1;
      if (stari) throw new NijePoslano(`U folderu „in” stoji nalog koji Tring server nije preuzeo (${stari}). Provjerite da li je Tring server upaljen. Čim se upali, odštampaće taj nalog.`);
      return `Folder „${f.h.name}” je spreman, isti kao za Access.`;
    }
    const t = await ping();
    if (!t.includes('KasaOdgovor')) throw new NijePoslano(`Na ${adresa()} se ne javlja Tring server.`);
    return `Tring server na ${adresa()} je dostupan.`;
  }

  // Kad odgovor nije stigao na vrijeme: kod foldera se može pročitati i kasnije (null ako ga još nema).
  async function provjeriOdgovor(n) {
    if (!n || n.nacin === 'direktno' || n.nacin !== nacin()) throw new NijePoslano('Za ovaj nalog kasnije provjere nema: pogledajte traku na kasi.');
    const o = await odgovorIzFoldera(folderi[n.nacin], n.nacin, imeNaloga(n.nacin, n.komanda, n.brojZahtjeva));
    if (!o) return null;
    if (n.nacin === 'access') return procitajTremol(o.tekst, n.reklamirani ? 'reklamirani' : 'racun', o.kada);
    const r = procitajOdgovor(o.tekst);
    if (!r.ok) throw new GreskaKase(`Kasa: ${r.greska}.`);
    return r;
  }

  return {
    pripremi, posalji, provjeri, provjeriOdgovor, nacin, adresa,
    folderIme: async () => { const n = nacin(); return n === 'direktno' ? '' : ((folderi[n] ||= {}).h ||= await spremljeniFolder(n))?.name || ''; },
    postaviFolder: (h) => { folderi[nacin()] = { h }; },
  };
}
