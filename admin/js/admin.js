/*
 * Admin: školjke i cijene, narudžbe, tekstovi, kontakt, politika privatnosti i fotografije stranice, objava i uvoz troškova iz Accessa.
 *
 * Sve se sprema samo (Firestore: sadrzaj/stranica i fotografije/{mjesto}). Stranica se mijenja tek
 * dugmetom "Objavi": ono pokrene novu izgradnju na Vercelu, koja pročita sadržaj i upiše ga u HTML.
 * Početne vrijednosti se čitaju sa same stranice, pa admin uvijek kreće od onoga što je objavljeno.
 */
import { podaci, probniNacin } from './podaci.js';
import { prijavaGreska } from './prijava.js';
import { napraviStatus, napraviPotvrdu } from './ui.js';
import { pripremiSliku } from './slike.js';
import { napraviPolitiku, politikaSaStranice, politikaPrazna } from './politika.js';
import { escapeHtml, cijeli, unesiBroj } from './format.js';
import { preuzmiExcel, procitajKopiju, ucitajZaKopiju, zaVracanje, opisRedova, opisFaktura, danaOd, dana, PODSJETI_DANA, mozeFolder, imeFoldera, izaberiFolder, folderZaKopiju, spremiKopiju, porukaKopije } from './kopija.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const status = napraviStatus($('[data-status]'));
const potvrdi = napraviPotvrdu();
const FARMA = window.FARMA;

/* ---------- Brojevi telefona ---------- */

const cifre = (t) => String(t || '').replace(/\D/g, '');
// "061 366 168", "+387 61 366 168", "0038761366168" -> "38761366168"
function medjunarodni(t) {
  let d = cifre(t);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `387${d.slice(1)}`;
  return d;
}
// "38761366168" -> "061 366 168"
function lokalni(d) {
  const n = d.startsWith('387') ? `0${d.slice(3)}` : d;
  return n.replace(/^(\d{3})(\d{3})(\d+)$/, '$1 $2 $3');
}

/* ---------- Početno stanje: ono što je sada na stranici ---------- */

async function procitajStranicu() {
  const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Razmaci se sažimaju, ali tvrdi razmak (&nbsp;, npr. "sa Velike") ostaje.
  const tekst = (el) => (el?.textContent || '').replace(/[ \t\r\n]+/g, ' ').trim();
  const polja = {};
  for (const el of $$('[data-uredi]', doc)) polja[el.dataset.uredi] = tekst(el);
  const tel = (n) => tekst($(`[data-telefon="${n}"]`, doc));
  Object.assign(polja, {
    'narudzbe.whatsapp': lokalni(FARMA.whatsapp),
    'narudzbe.dostavaOd': String(FARMA.deliveryHours.from),
    'narudzbe.dostavaDo': String(FARMA.deliveryHours.to),
    'kontakt.telefon1': tel(1) || FARMA.kontakt.telefoni[0] || '',
    'kontakt.telefon2': tel(2) || FARMA.kontakt.telefoni[1] || '',
    'kontakt.email': FARMA.email,
    'kontakt.facebook': FARMA.kontakt.facebook,
  });
  if (!polja['kontakt.adresa']) polja['kontakt.adresa'] = FARMA.kontakt.adresa;

  // Mjesta za fotografije: oblik i veličine uzima se od postojećih slika.
  const dim = (img) => ({ w: +img.getAttribute('width'), h: +img.getAttribute('height') });
  const src = (img) => `/${img.getAttribute('src')}`;
  const hero = $('.hero-photo img', doc);
  const velika = $('.about-frame-big img', doc);
  const mala = $('.about-frame-small img', doc);
  const glavne = [
    { id: 'hero', naziv: 'Naslovna fotografija', ...dim(hero), src: src(hero), alt: hero.alt, verzije: [{ k: 'full', w: dim(hero).w }, { k: 'telefon', w: 1100 }] },
    { id: 'o-nama', naziv: 'O nama, velika', ...dim(velika), src: src(velika), alt: velika.alt, verzije: [{ k: 'full', w: dim(velika).w }] },
    { id: 'o-nama-pile', naziv: 'O nama, mala', ...dim(mala), src: src(mala), alt: mala.alt, verzije: [{ k: 'full', w: dim(mala).w }] },
  ];
  const galerija = $$('.g-item', doc).map((b, i) => {
    const img = $('img', b);
    return { id: `galerija-${i + 1}`, naziv: `${i + 1}.`, ...dim(img), src: src(img), alt: img.alt, natpis: b.dataset.caption, verzije: [{ k: 'full', w: dim(img).w }, { k: '800', w: 800 }, { k: '480', w: 480 }] };
  });
  return { polja, glavne, galerija };
}

/* ---------- Provjera prije objave ---------- */

function greske(s) {
  const g = [];
  const p = s.polja;
  if (medjunarodni(p['narudzbe.whatsapp']).length < 10) g.push('WhatsApp broj nije potpun.');
  const od = Number(p['narudzbe.dostavaOd']);
  const doS = Number(p['narudzbe.dostavaDo']);
  if (!Number.isInteger(od) || !Number.isInteger(doS) || od < 0 || doS > 24 || od >= doS) g.push('Sati dostave: "od" i "do" moraju biti cijeli sati od 0 do 24, i "od" manji od "do".');
  if (cifre(p['kontakt.telefon1']).length < 6) g.push('Telefon 1 nije potpun.');
  if (p['kontakt.telefon2'] && cifre(p['kontakt.telefon2']).length < 6) g.push('Telefon 2 nije potpun (ili ga ostavite prazno).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p['kontakt.email'] || '')) g.push('E-mail nije ispravan.');
  if (p['kontakt.facebook'] && !/^https:\/\/(www\.|m\.)?facebook\.com\//.test(p['kontakt.facebook'])) g.push('Facebook adresa mora počinjati s https://www.facebook.com/');
  for (const [k, v] of Object.entries(p)) if (!k.startsWith('kontakt.telefon2') && !k.startsWith('kontakt.facebook') && !String(v ?? '').trim()) g.push(`Polje "${OZNAKE[k] || k}" je prazno.`);
  if (s.politika && politikaPrazna(s.politika)) g.push('Politika privatnosti nema teksta.');
  if (!s.proizvodi.length) g.push('Webshop mora imati bar jednu školjku.');
  s.proizvodi.forEach((x, i) => {
    const n = `Školjka ${i + 1}${x.name ? ` (${x.name})` : ''}`;
    if (!x.name?.trim() || !x.badge?.trim() || !x.desc?.trim()) g.push(`${n}: naziv, oznaka i opis su obavezni.`);
    if (!(x.price > 0)) g.push(`${n}: cijena mora biti veća od 0.`);
    if (!Number.isInteger(x.eggs) || x.eggs < 1 || x.eggs > 200) g.push(`${n}: broj jaja mora biti od 1 do 200.`);
  });
  return g;
}
const OZNAKE = {};

/* ---------- Pokretanje ---------- */

let p;
try {
  p = await podaci();
} catch (e) {
  $('[data-login]').hidden = false;
  $('[data-login-error]').textContent = e.message;
  throw e;
}
if (probniNacin) { $('[data-proba-note]').hidden = false; $('[data-proba]').hidden = false; }
for (const el of $$('[data-polje]')) OZNAKE[el.dataset.polje] = $(`label[for="${el.id}"]`)?.textContent || el.dataset.polje;

let s; // sadržaj: { polja, proizvodi, politika (null dok se ne mijenja), izmijenjeno, objavljeno }
let mjesta; // { glavne, galerija } sa stranice
let fotografije = new Map(); // id -> spremljena fotografija

let ucitano = false;
p.pratiPrijavu(async (korisnik) => {
  $('[data-login]').hidden = !!korisnik;
  $('[data-app]').hidden = !korisnik;
  if (!korisnik) { $('#email').focus(); return; }
  $('[data-who]').textContent = korisnik.email || '';
  if (ucitano) return;
  status('Učitavam…');
  try {
    const [stranica, spremljeno, foto, politikaNaStranici] = await Promise.all([procitajStranicu(), p.ucitajSadrzaj(), p.ucitajFotografije(), politikaSaStranice()]);
    mjesta = stranica;
    s = {
      polja: { ...stranica.polja, ...(spremljeno?.polja || {}) },
      proizvodi: spremljeno?.proizvodi || FARMA.products.map((x) => ({ ...x })),
      politika: spremljeno?.politika || null,
      izmijenjeno: spremljeno?.izmijenjeno || null,
      objavljeno: spremljeno?.objavljeno || null,
    };
    fotografije = new Map(foto.map((f) => [f.id, f]));
    popuniPolja();
    politika.postavi(politikaNaStranici, s.politika);
    crtajProizvode();
    crtajFotografije();
    stanjeObjave();
    prikaziKopiju();
    ucitano = true;
    status('');
  } catch (e) {
    console.error(e);
    status('Učitavanje nije uspjelo', true);
  }
});

$('[data-login-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('[data-login-error]').textContent = '';
  try { await p.prijava($('#email').value.trim(), $('#lozinka').value); } catch (err) { $('[data-login-error]').textContent = prijavaGreska(err); }
});
$('[data-odjava]').addEventListener('click', async () => { await spremiOdmah(); await p.odjava(); location.reload(); });

/* ---------- Spremanje ---------- */

let timer = 0;
let red = Promise.resolve();
let naCekanju = false;
function spremi() {
  s.izmijenjeno = new Date().toISOString();
  naCekanju = true;
  stanjeObjave();
  clearTimeout(timer);
  timer = setTimeout(spremiOdmah, 600);
}
function spremiOdmah() {
  clearTimeout(timer);
  if (!naCekanju) return red;
  naCekanju = false;
  status('Spremam…');
  const kopija = JSON.parse(JSON.stringify(s));
  red = red.then(() => p.spremiSadrzaj(kopija)).then(
    () => { if (!naCekanju) status('Spremljeno'); },
    (e) => { console.error(e); naCekanju = true; status('Spremanje nije uspjelo, provjerite internet', true); },
  );
  return red;
}
window.addEventListener('beforeunload', (e) => { if (naCekanju) { spremiOdmah(); e.preventDefault(); } });

// 19.12.26 u 14:05
function kada(iso) {
  const d = new Date(iso);
  const dd = (n) => String(n).padStart(2, '0');
  return `${dd(d.getDate())}.${dd(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} u ${dd(d.getHours())}:${dd(d.getMinutes())}`;
}

function stanjeObjave() {
  const el = $('[data-objava-stanje]');
  if (s.objavljeno && (!s.izmijenjeno || s.objavljeno >= s.izmijenjeno)) el.textContent = `Sve promjene su objavljene (${kada(s.objavljeno)}).`;
  else if (!s.izmijenjeno) el.textContent = 'Promjene se spremaju same. Na stranici se pojave kad pritisnete „Objavi na stranici”.';
  else el.textContent = 'Ima spremljenih promjena koje još nisu na stranici. Pritisnite „Objavi na stranici” kad završite.';
}

/* ---------- Polja (narudžbe, tekstovi, kontakt) ---------- */

// Tekstualna polja rastu s tekstom, pa nema skrola unutar polja (ni na mobitelu).
function rastegni(t) {
  if (t.tagName !== 'TEXTAREA') return;
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
}
let sirinaProzora = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === sirinaProzora) return;
  sirinaProzora = window.innerWidth;
  $$('textarea[data-polje]').forEach(rastegni);
});

function popuniPolja() {
  for (const el of $$('[data-polje]')) {
    el.value = s.polja[el.dataset.polje] ?? '';
    requestAnimationFrame(() => rastegni(el));
    el.addEventListener('input', () => {
      rastegni(el);
      s.polja[el.dataset.polje] = el.value;
      el.classList.toggle('is-error', !el.value.trim() && !/telefon2|facebook/.test(el.dataset.polje));
      politika.osvjeziKontakt();
      spremi();
    });
  }
}

/* ---------- Politika privatnosti ---------- */

const politika = napraviPolitiku({
  el: $('[data-politika]'),
  link: $('[data-link]'),
  kontakt: () => ({ email: s.polja['kontakt.email'] || '', telefon1: s.polja['kontakt.telefon1'] || '' }),
  promjena(nova) { s.politika = nova; spremi(); },
});

/* ---------- Školjke i cijene ---------- */

const tbody = $('[data-proizvodi] tbody');
const cijena = (n) => (Number.isFinite(n) ? String(n).replace('.', ',') : '');

function crtajProizvode() {
  tbody.innerHTML = s.proizvodi.map((x, i) => `
    <tr data-i="${i}">
      <td class="ed-naziv" data-oznaka="Naziv"><input class="input" data-f="name" value="${escapeHtml(x.name)}" aria-label="Naziv" maxlength="60"></td>
      <td class="ed-oznaka" data-oznaka="Oznaka"><input class="input input-s" data-f="badge" value="${escapeHtml(x.badge)}" aria-label="Oznaka" maxlength="8"></td>
      <td class="ed-opis" data-oznaka="Opis"><input class="input" data-f="desc" value="${escapeHtml(x.desc)}" aria-label="Opis" maxlength="40"></td>
      <td class="ed-jaja" data-oznaka="Broj jaja"><input class="input input-s num" data-f="eggs" value="${x.eggs ?? ''}" inputmode="numeric" aria-label="Broj jaja"></td>
      <td class="ed-cijena" data-oznaka="Cijena (KM)"><input class="input input-s num" data-f="price" value="${cijena(x.price)}" inputmode="decimal" aria-label="Cijena u KM"></td>
      <td class="row-actions">
        <button class="icon-btn" type="button" data-pomjeri="-1" aria-label="Pomjeri gore" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" type="button" data-pomjeri="1" aria-label="Pomjeri dole" ${i === s.proizvodi.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-btn icon-btn-x" type="button" data-obrisi aria-label="Obriši školjku">✕</button>
      </td>
    </tr>`).join('');
}

// Crtež školjke: broj redova i kolona udubljenja prema broju jaja.
function podlozak(jaja) {
  if (jaja === 30) return [6, 5];
  if (jaja === 10) return [5, 2];
  const redova = Math.max(1, Math.round(Math.sqrt(jaja / 1.3)));
  return [Math.ceil(jaja / redova), redova];
}

tbody.addEventListener('input', (e) => {
  const inp = e.target.closest('[data-f]');
  if (!inp) return;
  const x = s.proizvodi[+inp.closest('tr').dataset.i];
  const f = inp.dataset.f;
  if (f === 'eggs') {
    const n = Number(cifre(inp.value));
    x.eggs = inp.value.trim() ? n : null;
    if (x.eggs) x.tray = podlozak(x.eggs);
    inp.classList.toggle('is-error', !(x.eggs >= 1 && x.eggs <= 200));
  } else if (f === 'price') {
    const n = unesiBroj(inp.value).vrijednost;
    x.price = Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
    inp.classList.toggle('is-error', !(x.price > 0));
  } else {
    x[f] = inp.value;
    inp.classList.toggle('is-error', !inp.value.trim());
  }
  spremi();
});
tbody.addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const i = +btn.closest('tr').dataset.i;
  if (btn.dataset.pomjeri) {
    const j = i + Number(btn.dataset.pomjeri);
    [s.proizvodi[i], s.proizvodi[j]] = [s.proizvodi[j], s.proizvodi[i]];
    crtajProizvode();
    $(`tr[data-i="${j}"] [data-pomjeri="${btn.dataset.pomjeri}"]`, tbody)?.focus();
    spremi();
  } else if (btn.hasAttribute('data-obrisi')) {
    if (s.proizvodi.length === 1) { status('Webshop mora imati bar jednu školjku', true); return; }
    if (!(await potvrdi('Obrisati školjku?', `„${s.proizvodi[i].name}” više neće biti u webshopu nakon objave.`, 'Obriši'))) return;
    s.proizvodi.splice(i, 1);
    crtajProizvode();
    spremi();
  }
});
$('[data-dodaj-proizvod]').addEventListener('click', () => {
  s.proizvodi.push({ id: `p${Date.now().toString(36)}`, name: '', badge: '', desc: '30 jaja', price: null, eggs: 30, tray: [6, 5], eggScale: 0.84, max: 99 });
  crtajProizvode();
  $(`tr[data-i="${s.proizvodi.length - 1}"] [data-f="name"]`, tbody).focus();
  spremi();
});

/* ---------- Fotografije ---------- */

function slikaZa(m) {
  const f = fotografije.get(m.id);
  return { src: f?.varijante?.['800'] || f?.varijante?.full || m.src, alt: f?.alt ?? m.alt, natpis: f?.natpis ?? m.natpis, zamijenjena: !!f?.varijante };
}

function kartica(m, galerija) {
  const v = slikaZa(m);
  return `
    <figure class="photo" data-mjesto="${m.id}">
      <label class="photo-img">
        <img src="${escapeHtml(v.src)}" alt="">
        <span class="photo-change">Zamijeni</span>
        <input type="file" accept="image/*" data-foto-datoteka hidden>
      </label>
      <figcaption>
        <b>${escapeHtml(m.naziv)}</b>${v.zamijenjena ? ' <span class="photo-tag">nova</span>' : ''}
        ${galerija ? `<label class="mini">Natpis<input class="input" data-foto-polje="natpis" value="${escapeHtml(v.natpis)}" maxlength="60"></label>` : ''}
        <label class="mini">Opis za slijepe i Google<input class="input" data-foto-polje="alt" value="${escapeHtml(v.alt)}" maxlength="160"></label>
        ${fotografije.has(m.id) ? '<button class="text-btn" type="button" data-foto-vrati>Vrati staru</button>' : ''}
      </figcaption>
    </figure>`;
}

function crtajFotografije() {
  $('[data-foto-glavne]').innerHTML = mjesta.glavne.map((m) => kartica(m, false)).join('');
  $('[data-foto-galerija]').innerHTML = mjesta.galerija.map((m) => kartica(m, true)).join('');
}
const mjestoPo = (id) => [...mjesta.glavne, ...mjesta.galerija].find((m) => m.id === id);

async function spremiFoto(m, izmjena) {
  const stara = fotografije.get(m.id) || { id: m.id };
  const nova = { ...stara, ...izmjena, id: m.id, izmijenjeno: new Date().toISOString() };
  fotografije.set(m.id, nova);
  status('Spremam…');
  await p.spremiFotografiju(nova);
  spremi();
}

const fotoTimeri = {};
for (const sel of ['[data-foto-glavne]', '[data-foto-galerija]']) {
  const el = $(sel);
  el.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-foto-datoteka]');
    if (!inp?.files[0]) return;
    const m = mjestoPo(inp.closest('[data-mjesto]').dataset.mjesto);
    const fig = inp.closest('.photo');
    fig.classList.add('is-busy');
    status('Pripremam fotografiju…');
    try {
      const slika = await pripremiSliku(inp.files[0], m.w / m.h, m.verzije);
      const alt = $('[data-foto-polje="alt"]', fig).value;
      await spremiFoto(m, { ...slika, alt, ...(m.natpis !== undefined ? { natpis: $('[data-foto-polje="natpis"]', fig).value } : {}) });
      crtajFotografije();
      status('Fotografija spremljena');
      $(`[data-mjesto="${m.id}"] [data-foto-polje="alt"]`)?.select();
    } catch (err) {
      console.error(err);
      fig.classList.remove('is-busy');
      status(err.message || 'Fotografija nije spremljena', true);
    }
    inp.value = '';
  });
  el.addEventListener('input', (e) => {
    const inp = e.target.closest('[data-foto-polje]');
    if (!inp) return;
    const m = mjestoPo(inp.closest('[data-mjesto]').dataset.mjesto);
    const fig = inp.closest('.photo');
    clearTimeout(fotoTimeri[m.id]);
    fotoTimeri[m.id] = setTimeout(() => {
      const izmjena = { alt: $('[data-foto-polje="alt"]', fig).value };
      if (m.natpis !== undefined) izmjena.natpis = $('[data-foto-polje="natpis"]', fig).value;
      spremiFoto(m, izmjena).then(() => status('Spremljeno'), () => status('Spremanje nije uspjelo', true));
    }, 600);
  });
  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-foto-vrati]');
    if (!btn) return;
    const m = mjestoPo(btn.closest('[data-mjesto]').dataset.mjesto);
    if (!(await potvrdi('Vratiti staru fotografiju?', 'Nakon objave na tom mjestu će opet biti fotografija koja je bila prije, s istim natpisom i opisom.', 'Vrati'))) return;
    fotografije.delete(m.id);
    await p.obrisiFotografiju(m.id);
    crtajFotografije();
    spremi();
  });
}

/* ---------- Objava ---------- */

$('[data-objavi]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  await spremiOdmah();
  const g = greske(s);
  if (g.length) {
    await potvrdi('Prvo ispravite', g.slice(0, 6).join(' '), 'U redu');
    return;
  }
  if (!(await potvrdi('Objaviti promjene?', 'Stranica će biti ažurirana za oko minutu. Do tada je vidljiva prethodna verzija.', 'Objavi'))) return;
  btn.disabled = true;
  status('Pokrećem objavu…');
  try {
    // Izgradnja čita sadržaj iz Firestorea, pa se on prvo mora spremiti (i kad ništa nije mijenjano).
    naCekanju = true;
    await spremiOdmah();
    if (naCekanju) throw new Error('sadržaj nije spremljen, provjerite internet');
    // Objavljena verzija se čuva posebno: izgradnja je čita, pa nedovršene izmjene ne idu na stranicu.
    await p.spremiObjavu({ polja: structuredClone(s.polja), proizvodi: structuredClone(s.proizvodi), politika: structuredClone(s.politika), kada: new Date().toISOString() });
    if (probniNacin) {
      await new Promise((r) => setTimeout(r, 400));
    } else {
      const odg = await fetch('/api/objavi', { method: 'POST', headers: { Authorization: `Bearer ${await p.token()}` } });
      if (!odg.ok) throw new Error((await odg.json().catch(() => ({}))).greska || `Greška ${odg.status}`);
    }
    s.objavljeno = new Date().toISOString();
    naCekanju = true;
    await spremiOdmah();
    stanjeObjave();
    status(probniNacin ? 'Probni način: objava se ovdje samo glumi' : 'Objava pokrenuta, stranica će biti ažurirana za oko minutu', false, true);
  } catch (err) {
    console.error(err);
    status(`Objava nije uspjela: ${err.message}`, true);
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Rezervna kopija CRM-a (finansije i fakture) ---------- */

async function prikaziKopiju() {
  const el = $('[data-kopija-info]');
  try {
    const m = await p.ucitajMeta();
    const staro = !m.zadnjaKopija || m.faktura === undefined || danaOd(m.zadnjaKopija) >= PODSJETI_DANA;
    el.textContent = m.zadnjaKopija
      ? `Zadnja kopija: ${kada(m.zadnjaKopija)}, ${cijeli(m.redova)} redova finansija${m.faktura === undefined ? ', bez faktura' : ` i ${cijeli(m.faktura)} faktura`}${staro ? `, prije ${dana(danaOd(m.zadnjaKopija))}. Preuzmite novu.` : '.'}`
      : 'Kopija još nije preuzeta.';
    el.classList.toggle('is-warn', staro);
  } catch (err) {
    console.error(err);
    el.textContent = '';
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

async function preuzmiIzCrma(btn, ucitaj, prazno, fn) {
  btn.disabled = true;
  status('Pravim kopiju…');
  try {
    const sve = await ucitaj();
    if (!sve) { status(prazno, true); return null; }
    await fn(sve);
    status('Kopija preuzeta');
    return sve;
  } catch (err) {
    console.error(err);
    status('Kopija nije napravljena, provjerite internet', true);
    return null;
  } finally {
    btn.disabled = false;
  }
}

$('[data-kopija]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  const cilj = await folderZaKopiju();
  btn.disabled = false;
  if (cilj.otkazano) { status('Kopija nije spremljena: folder nije izabran', true); return; }
  let k;
  const sve = await preuzmiIzCrma(btn, async () => { const s = await ucitajZaKopiju(p); return s.redovi.length || s.fakture.length ? s : null; }, 'U CRM-u još nema podataka', async (s) => { k = await spremiKopiju(s, cilj.folder); });
  if (!sve) return;
  status(porukaKopije(k));
  await p.spremiMeta({ zadnjaKopija: k.sada.toISOString(), redova: sve.redovi.length, faktura: sve.fakture.length }).catch(console.error);
  prikaziKopiju();
});
$('[data-kopija-excel]').addEventListener('click', (e) => preuzmiIzCrma(e.currentTarget, async () => { const r = await p.ucitajTroskove(); return r.length ? r : null; }, 'U Finansijama nema stavki', preuzmiExcel));

// Vraćanje: datoteka se prvo provjeri, pa potvrda, pa se preuzme kopija trenutnog stanja, pa tek onda upis.
$('[data-vrati]').addEventListener('change', async (e) => {
  const inp = e.target;
  const file = inp.files[0];
  inp.value = '';
  if (!file) return;
  const info = $('[data-vrati-info]');
  info.textContent = '';
  let k;
  try { k = procitajKopiju(await file.text()); } catch (err) { info.textContent = err.message; return; }
  let trenutno;
  try { trenutno = await ucitajZaKopiju(p); } catch (err) { console.error(err); info.textContent = 'Podaci iz CRM-a se ne mogu učitati, provjerite internet. Ništa nije promijenjeno.'; return; }
  const odakle = k.izvor === 'kopija' ? `Kopija od ${kada(k.napravljeno)}` : 'Izvoz iz Accessa';
  const v = k.fakture ? zaVracanje(k, trenutno) : null;
  const promjena = v && (v.fakture.length || Object.keys(v.kupci).length || Object.keys(v.artikli).length);
  const finansije = k.redovi.length ? `Finansije: ${opisRedova(k.redovi)}${trenutno.redovi.length ? ` Zamijeniće ono što je sada u CRM-u: ${opisRedova(trenutno.redovi)}` : ''}` : 'Finansija u kopiji nema, u CRM-u ostaju kakve jesu.';
  const fakture = !v ? 'Faktura u ovoj datoteci nema, u CRM-u ostaju kakve jesu.'
    : `Fakture u kopiji: ${opisFaktura(k.fakture)}. ${v.fakture.length ? `Vraća se njih ${cijeli(v.fakture.length)}, jer u CRM-u nedostaju ili su drugačije.` : 'Sve su već u CRM-u.'}${v.novije ? ` Novije (${cijeli(v.novije)}) ostaju.` : ''}${v.zadrzane ? ` Fiskalizovane poslije kopije (${cijeli(v.zadrzane)}) ostaju kakve su.` : ''}`;
  const imaSta = trenutno.redovi.length || trenutno.fakture.length;
  if (!(await potvrdi('Vratiti CRM iz kopije?', [`${odakle}.`, finansije, fakture, imaSta && 'Prije toga se sprema kopija trenutnog stanja.'].filter(Boolean).join('\n\n'), 'Vrati'))) return;
  if (imaSta) await spremiKopiju(trenutno, (await folderZaKopiju({ pitaj: false })).folder, 'crm-prije-vracanja');
  status('Vraćam…');
  const vraceno = [];
  try {
    if (promjena || (v && Object.keys(v.postavke).length)) { await p.uveziFakture(v); }
    if (v) vraceno.push(`fakture (${cijeli(v.fakture.length)})`);
    if (k.redovi.length) { await p.uvezi(k.redovi); vraceno.push(`finansije (${opisRedova(k.redovi).replace(/\.$/, '')})`); }
    info.textContent = `Vraćeno: ${vraceno.join(' i ')}.`;
    status('CRM je vraćen iz kopije');
  } catch (err) {
    console.error(err);
    status('Vraćanje nije uspjelo', true);
    info.textContent = vraceno.length ? `Vraćeno je samo: ${vraceno.join(' i ')}. Ostalo nije promijenjeno, probajte ponovo.` : 'Vraćanje nije uspjelo. Ništa nije promijenjeno, probajte ponovo.';
  }
});
