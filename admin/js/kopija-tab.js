/*
 * Tab Kopija u CRM-u: preuzimanje rezervne kopije, finansije za Excel, folder za kopije i vraćanje iz kopije.
 * Samo čitanje, provjera i zapis datoteke su u kopija.js. Podsjetnik u Finansijama koristi isto preuzimanje.
 *
 * Tabela i fakture drže podatke u memoriji, pa se poslije vraćanja CRM ponovo učita (da se staro stanje s ekrana
 * ne bi upisalo preko vraćenog) i otvori na ovom tabu s porukom šta je vraćeno.
 */
import { preuzmiExcel, procitajKopiju, ucitajZaKopiju, zaVracanje, opisRedova, opisFaktura, danaOd, dana, PODSJETI_DANA, mozeFolder, imeFoldera, izaberiFolder, folderZaKopiju, spremiKopiju, porukaKopije } from './kopija.js';
import { cijeli, escapeHtml, kada } from './format.js';

const PORUKA_KLJUC = 'crm-kopija-poruka';

export function napraviKopiju({ el, pozadina: p, status, potvrdi, poslijeKopije }) {
  const $ = (s) => el.querySelector(s);
  const info = $('[data-kopija-vraceno]');
  const pisi = (tekst, greska = false) => { info.textContent = tekst; info.classList.toggle('is-warn', greska); };

  let poruka = null;
  try { poruka = JSON.parse(sessionStorage.getItem(PORUKA_KLJUC)); sessionStorage.removeItem(PORUKA_KLJUC); } catch { /* bez poruke */ }
  if (poruka) pisi(poruka.tekst, poruka.greska);

  /* ---------- Preuzimanje ---------- */

  async function prikazi() {
    const zadnja = $('[data-kopija-info]');
    try {
      const m = await p.ucitajMeta();
      const staro = !m.zadnjaKopija || m.faktura === undefined || danaOd(m.zadnjaKopija) >= PODSJETI_DANA;
      zadnja.textContent = m.zadnjaKopija
        ? `Zadnja kopija: ${kada(m.zadnjaKopija)}, ${cijeli(m.redova)} redova finansija${m.faktura === undefined ? ', bez faktura' : ` i ${cijeli(m.faktura)} faktura`}${staro ? `, prije ${dana(danaOd(m.zadnjaKopija))}. Preuzmite novu.` : '.'}`
        : 'Kopija još nije preuzeta.';
      zadnja.classList.toggle('is-warn', staro);
    } catch (err) {
      console.error(err);
      zadnja.textContent = '';
    }
    prikaziFolder();
  }

  // Gdje se spremaju kopije: izabrani folder (Chrome i Edge na računaru) ili Preuzimanja.
  async function prikaziFolder() {
    const tekst = $('[data-kopija-folder-tekst]');
    const btn = $('[data-kopija-folder]');
    if (!mozeFolder()) {
      tekst.textContent = 'Ovaj preglednik sprema kopije u Preuzimanja. Folder se može izabrati u Chrome-u ili Edge-u na računaru.';
      btn.hidden = true;
      return;
    }
    const ime = await imeFoldera();
    tekst.innerHTML = ime
      ? `Kopije se spremaju u folder <b>${escapeHtml(ime)}</b>.`
      : 'Folder za kopije još nije izabran. Pri prvoj kopiji izaberite folder (npr. na USB-u ili u Google Driveu).';
    btn.textContent = ime ? 'Promijeni folder' : 'Izaberi folder';
    btn.hidden = false;
  }

  // Zove se odmah na klik: izbor foldera i dozvola za njega traže klik.
  async function preuzmi(btn) {
    btn.disabled = true;
    try {
      const cilj = await folderZaKopiju();
      if (cilj.otkazano) { status('Kopija nije spremljena: folder nije izabran', true); return; }
      status('Pravim kopiju…');
      const sve = await ucitajZaKopiju(p);
      if (!sve.redovi.length && !sve.fakture.length) { status('U CRM-u još nema podataka', true); return; }
      const k = await spremiKopiju(sve, cilj.folder);
      status(porukaKopije(k));
      await p.spremiMeta({ zadnjaKopija: k.sada.toISOString(), redova: sve.redovi.length, faktura: sve.fakture.length }).catch(console.error);
      poslijeKopije();
      if (!el.hidden) prikazi();
    } catch (err) {
      console.error(err);
      status('Kopija nije napravljena, provjerite internet', true);
    } finally {
      btn.disabled = false;
    }
  }

  $('[data-kopija]').addEventListener('click', (e) => preuzmi(e.currentTarget));

  $('[data-kopija-excel]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const redovi = await p.ucitajTroskove();
      if (!redovi.length) { status('U Finansijama nema stavki', true); return; }
      preuzmiExcel(redovi);
      status('Finansije preuzete za Excel');
    } catch (err) {
      console.error(err);
      status('Finansije nisu preuzete, provjerite internet', true);
    } finally {
      btn.disabled = false;
    }
  });

  $('[data-kopija-folder]').addEventListener('click', async () => {
    try {
      const h = await izaberiFolder();
      if (h) status(`Kopije će se spremati u folder „${h.name}”`);
    } catch (err) {
      console.error(err);
      status('Folder nije izabran', true);
    }
    prikaziFolder();
  });

  /* ---------- Vraćanje: provjera datoteke, potvrda, kopija trenutnog stanja, pa tek onda upis ---------- */

  $('[data-kopija-vrati]').addEventListener('change', async (e) => {
    const inp = e.target;
    const file = inp.files[0];
    inp.value = '';
    if (!file) return;
    pisi('');
    let k;
    try { k = procitajKopiju(await file.text()); } catch (err) { pisi(err.message, true); return; }
    let trenutno;
    try { trenutno = await ucitajZaKopiju(p); } catch (err) { console.error(err); pisi('Podaci iz CRM-a se ne mogu učitati, provjerite internet. Ništa nije promijenjeno.', true); return; }
    const odakle = k.izvor === 'kopija' ? `Kopija od ${kada(k.napravljeno)}` : 'Izvoz iz Accessa';
    const v = k.fakture ? zaVracanje(k, trenutno) : null;
    const promjena = v && (v.fakture.length || Object.keys(v.kupci).length || Object.keys(v.artikli).length || Object.keys(v.postavke).length);
    const finansije = k.redovi.length ? `Finansije: ${opisRedova(k.redovi)}${trenutno.redovi.length ? ` Zamijeniće ono što je sada u CRM-u: ${opisRedova(trenutno.redovi)}` : ''}` : 'Finansija u kopiji nema, u CRM-u ostaju kakve jesu.';
    const fakture = !v ? 'Faktura u ovoj datoteci nema, u CRM-u ostaju kakve jesu.'
      : `Fakture u kopiji: ${opisFaktura(k.fakture)}. ${v.fakture.length ? `Vraća se njih ${cijeli(v.fakture.length)}, jer u CRM-u nedostaju ili su drugačije.` : 'Sve su već u CRM-u.'}${v.novije ? ` Novije (${cijeli(v.novije)}) ostaju.` : ''}${v.zadrzane ? ` Fiskalizovane poslije kopije (${cijeli(v.zadrzane)}) ostaju kakve su.` : ''}`;
    const imaSta = trenutno.redovi.length || trenutno.fakture.length;
    if (!(await potvrdi('Vratiti CRM iz kopije?', [`${odakle}.`, finansije, fakture, imaSta && 'Prije toga se sprema kopija trenutnog stanja.'].filter(Boolean).join('\n\n'), 'Vrati'))) return;
    if (imaSta) await spremiKopiju(trenutno, (await folderZaKopiju({ pitaj: false })).folder, 'crm-prije-vracanja');
    status('Vraćam…');
    const vraceno = [];
    let greska = false;
    try {
      if (promjena) await p.uveziFakture(v);
      if (v) vraceno.push(`fakture (${cijeli(v.fakture.length)})`);
      if (k.redovi.length) { await p.uvezi(k.redovi); vraceno.push(`finansije (${opisRedova(k.redovi).replace(/\.$/, '')})`); }
    } catch (err) {
      console.error(err);
      greska = true;
      if (!vraceno.length) { status('Vraćanje nije uspjelo', true); pisi('Vraćanje nije uspjelo. Ništa nije promijenjeno, probajte ponovo.', true); return; }
    }
    const tekst = greska ? `Vraćeno je samo: ${vraceno.join(' i ')}. Ostalo nije promijenjeno, probajte ponovo.` : `Vraćeno: ${vraceno.join(' i ')}.`;
    pisi(tekst, greska);
    try { sessionStorage.setItem(PORUKA_KLJUC, JSON.stringify({ tekst, greska })); } catch { /* poruka se vidi do osvježavanja */ }
    setTimeout(() => window.location.reload(), 700); // da se preuzimanje kopije prije vraćanja stigne pokrenuti
  });

  return { otvori: prikazi, preuzmi, poslijeVracanja: !!poruka };
}
