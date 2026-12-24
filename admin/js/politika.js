/*
 * Uređivač politike privatnosti: tekst se mijenja onako kako izgleda na stranici.
 *
 * Ne sprema se HTML, nego blokovi, pa ni tekst zalijepljen iz Worda ne može pokvariti stranicu:
 *   { datum: '2026-11-04', blokovi: [{ v: 'h2' | 'p' | 'li', d: [{ t: 'tekst', b: true, a: 'https://…' } | { k: 'email' | 'telefon1' }] }] }
 * HTML iz njih pravi scripts/build.js (upisiPolitiku) pri objavi. Dijelovi { k } su kontakt iz dijela Kontakt.
 */
import { escapeHtml, danasIso } from './format.js';

const MJESECI = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
const DOZVOLJEN_LINK = /^(https?:\/\/|mailto:|tel:)[^\s"<>]+$/i;
const BLOK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE|TBODY|THEAD|TR|TD|TH)$/;
const PRESKOCI = /^(SCRIPT|STYLE|TITLE|META|LINK|TEMPLATE|IMG|SVG|IFRAME|OBJECT)$/i;

// '2026-11-04' -> '4. novembar 2026.'
const datumTekst = (iso) => { const [g, m, d] = iso.split('-').map(Number); return `${d}. ${MJESECI[m - 1]} ${g}.`; };

/* ---------- HTML -> blokovi ---------- */

// Spoji susjedne dijelove istog izgleda, sažmi razmake i odbaci prazno.
function sredi(blok) {
  const d = [];
  for (const x of blok.d) {
    if (x.k) { d.push({ k: x.k }); continue; }
    const b = x.b && blok.v !== 'h2';
    const zadnji = d[d.length - 1];
    if (zadnji && !zadnji.k && !!zadnji.b === !!b && (zadnji.a || '') === (x.a || '')) zadnji.t += x.t;
    else d.push({ t: x.t, ...(b ? { b: true } : {}), ...(x.a ? { a: x.a } : {}) });
  }
  let razmak = true; // početak bloka: bez razmaka
  for (const x of d) {
    if (x.k) { razmak = false; continue; }
    x.t = x.t.replace(/[\s\u00a0]+/g, ' ');
    if (razmak) x.t = x.t.replace(/^ /, '');
    if (x.t) razmak = x.t.endsWith(' ');
  }
  while (d.length && !d[d.length - 1].k) {
    const z = d[d.length - 1];
    z.t = z.t.replace(/ $/, '');
    if (z.t) break;
    d.pop();
  }
  return { v: blok.v, d: d.filter((x) => x.k || x.t) };
}

export function procitajBlokove(korijen) {
  const blokovi = [];
  let otvoren = null;
  const zatvori = () => {
    if (!otvoren) return;
    const b = sredi(otvoren);
    if (b.d.some((x) => x.k || x.t.trim())) blokovi.push(b);
    otvoren = null;
  };
  const dodaj = (dio, v) => { otvoren ||= { v, d: [] }; otvoren.d.push(dio); };
  const hod = (cvor, u) => {
    for (const n of cvor.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) { if (n.data) dodaj({ t: n.data, b: u.b, a: u.a }, u.v); continue; }
      if (n.nodeType !== Node.ELEMENT_NODE || PRESKOCI.test(n.tagName)) continue;
      const ime = n.tagName;
      if (ime === 'BR') { zatvori(); continue; }
      if (BLOK.test(ime)) {
        const v = /^H\d$/.test(ime) ? 'h2' : (ime === 'LI' || u.v === 'li') ? 'li' : 'p';
        zatvori();
        hod(n, { v, b: false, a: '' });
        zatvori();
        continue;
      }
      if (n.hasAttribute('data-email')) { dodaj({ k: 'email' }, u.v); continue; }
      if (n.dataset.telefon === '1') { dodaj({ k: 'telefon1' }, u.v); continue; }
      const link = ime === 'A' ? n.getAttribute('href') || '' : '';
      hod(n, { v: u.v, b: u.b || ime === 'B' || ime === 'STRONG', a: DOZVOLJEN_LINK.test(link) ? link : u.a });
    }
  };
  hod(korijen, { v: 'p', b: false, a: '' });
  zatvori();
  return blokovi;
}

// Politika kakva je sada na stranici.
export async function politikaSaStranice() {
  const html = await (await fetch('/privatnost.html', { cache: 'no-store' })).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const legal = doc.querySelector('.legal');
  const datum = legal.querySelector('.legal-date time').getAttribute('datetime');
  legal.querySelectorAll('h1, .legal-date').forEach((el) => el.remove());
  return { datum, blokovi: procitajBlokove(legal) };
}

export const politikaPrazna = (p) => !p.blokovi.some((b) => b.v !== 'h2');

/* ---------- Blokovi -> HTML u uređivaču ---------- */

function uHtml(blokovi, kontakt) {
  const dio = (x) => {
    if (x.k === 'email') return `<a class="ur-kontakt" data-email contenteditable="false" title="Mijenja se u dijelu Kontakt">${escapeHtml(kontakt().email)}</a>`;
    if (x.k === 'telefon1') return `<a class="ur-kontakt" data-telefon="1" contenteditable="false" title="Mijenja se u dijelu Kontakt">${escapeHtml(kontakt().telefon1)}</a>`;
    let t = escapeHtml(x.t).replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    if (x.b) t = `<b>${t}</b>`;
    return x.a && DOZVOLJEN_LINK.test(x.a) ? `<a href="${escapeHtml(x.a)}">${t}</a>` : t;
  };
  let html = '';
  blokovi.forEach((b, i) => {
    const s = b.d.map(dio).join('');
    if (b.v !== 'li') { html += `<${b.v === 'h2' ? 'h2' : 'p'}>${s}</${b.v === 'h2' ? 'h2' : 'p'}>`; return; }
    if (blokovi[i - 1]?.v !== 'li') html += '<ul>';
    html += `<li>${s}</li>`;
    if (blokovi[i + 1]?.v !== 'li') html += '</ul>';
  });
  return html || '<p><br></p>';
}

// "vasa-stranica.ba" -> "https://vasa-stranica.ba", "ime@mail.ba" -> "mailto:ime@mail.ba"; neispravno -> ''
function srediLink(unos) {
  let a = unos.trim();
  if (/^[^\s@/:]+@[^\s@]+\.[^\s@]+$/.test(a)) a = `mailto:${a}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(a)) a = `https://${a}`;
  if (!DOZVOLJEN_LINK.test(a)) return '';
  try {
    const u = new URL(a);
    return /^https?:$/.test(u.protocol) && !u.hostname.includes('.') ? '' : a;
  } catch { return ''; }
}

/* ---------- Uređivač ---------- */

export function napraviPolitiku({ el, link, kontakt, promjena }) {
  const $ = (s) => el.querySelector(s);
  const tekst = $('[data-politika-tekst]');
  const alati = [...el.querySelectorAll('[data-alat]')];
  const dugme = $('[data-politika-otvori]');
  const okvir = $('[data-politika-okvir]');
  let naStranici; // ono što je objavljeno
  let sada;
  let uLinku = false;

  const prikaziDatum = () => { $('[data-politika-datum]').textContent = datumTekst(sada.datum); };
  const crtaj = () => { tekst.innerHTML = uHtml(sada.blokovi, kontakt); };
  const uTekstu = (n) => n && tekst.contains(n);
  const roditelj = (ime) => {
    const s = getSelection();
    const n = s.rangeCount && uTekstu(s.anchorNode) ? s.anchorNode : null;
    return (n?.nodeType === Node.ELEMENT_NODE ? n : n?.parentElement)?.closest(`[data-politika-tekst] ${ime}`) || null;
  };

  function izmijenjeno() {
    const blokovi = procitajBlokove(tekst);
    // Vraćeno na ono što je već na stranici: ostaje i stari datum.
    const isto = JSON.stringify(blokovi) === JSON.stringify(naStranici.blokovi);
    sada = { datum: isto ? naStranici.datum : danasIso(), blokovi };
    tekst.classList.toggle('is-error', politikaPrazna(sada));
    prikaziDatum();
    promjena(sada);
  }

  function stanjeAlata() {
    const st = { naslov: !!roditelj('h2'), lista: !!roditelj('li'), link: !!roditelj('a[href]'), podebljano: false };
    const bezPodebljanog = st.naslov || !!roditelj('> p:first-child'); // naslov i istaknuti pasus su već podebljani
    try { st.podebljano = !bezPodebljanog && uTekstu(getSelection().anchorNode) && document.queryCommandState('bold'); } catch { /* */ }
    for (const a of alati) if (a.dataset.alat in st) a.setAttribute('aria-pressed', String(!!st[a.dataset.alat]));
    alati.find((a) => a.dataset.alat === 'podebljano').disabled = bezPodebljanog;
  }

  const naredba = (ime, v) => document.execCommand(ime, false, v);
  // Lista i naslov mijenjaju oblik bloka, a preglednik pritom zamijeni čvorove i kursor vrati na početak reda.
  // Zato se mjesto pamti kao broj znakova od početka teksta: slova ostaju ista, samo im se promijeni okvir.
  const slova = () => { const h = document.createTreeWalker(tekst, NodeFilter.SHOW_TEXT); const n = []; while (h.nextNode()) n.push(h.currentNode); return n; };
  function mjesto(cvor, i) {
    if (cvor?.nodeType !== Node.TEXT_NODE || !uTekstu(cvor)) return null;
    let n = i;
    for (const t of slova()) { if (t === cvor) break; n += t.length; }
    return { n, pocetak: i === 0 };
  }
  function nadji(m) {
    let ostalo = m.n;
    for (const t of slova()) {
      if (m.pocetak ? ostalo < t.length : ostalo <= t.length) return [t, ostalo];
      ostalo -= t.length;
    }
    return null;
  }
  function oblikBloka(ime, v) {
    const s = getSelection();
    const od = mjesto(s.anchorNode, s.anchorOffset);
    const doM = mjesto(s.focusNode, s.focusOffset);
    naredba(ime, v);
    const a = od && nadji(od);
    const f = doM && nadji(doM);
    if (a && f) s.setBaseAndExtent(...a, ...f);
  }
  const ALATI = {
    naslov() {
      if (roditelj('li')) oblikBloka('insertUnorderedList');
      oblikBloka('formatBlock', roditelj('h2') ? 'p' : 'h2');
    },
    podebljano() { naredba('bold'); },
    lista() {
      if (roditelj('h2')) oblikBloka('formatBlock', 'p');
      oblikBloka('insertUnorderedList');
    },
    ponisti() { naredba('undo'); },
    link() { otvoriLink(); },
  };

  function otvoriLink() {
    const s = getSelection();
    const postojeci = roditelj('a[href]');
    const raspon = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    if (postojeci) raspon.selectNodeContents(postojeci);
    const ima = raspon && uTekstu(raspon.commonAncestorContainer) && raspon.toString().trim();
    const polje = link.querySelector('input');
    const greska = link.querySelector('[data-link-greska]');
    link.querySelector('[data-link-tekst]').textContent = ima ? `Tekst linka: „${raspon.toString().trim().slice(0, 80)}”` : 'Prvo u tekstu označite riječi koje treba da budu link.';
    link.querySelector('[data-link-polje]').hidden = !ima;
    link.querySelector('[data-link-spremi]').hidden = !ima;
    link.querySelector('[data-link-ukloni]').hidden = !postojeci;
    polje.value = postojeci?.getAttribute('href') || '';
    greska.textContent = '';
    uLinku = true;
    const vrati = () => { tekst.focus({ preventScroll: true }); if (raspon && uTekstu(raspon.commonAncestorContainer)) { s.removeAllRanges(); s.addRange(raspon); } };
    const kraj = (radnja) => { link.close(); vrati(); uLinku = false; radnja?.(); stanjeAlata(); };
    link.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      if (!ima) { kraj(); return; }
      const a = srediLink(polje.value);
      if (!a) { greska.textContent = 'Adresa nije ispravna. Primjer: https://www.primjer.ba'; polje.focus(); return; }
      kraj(() => naredba('createLink', a));
    };
    link.querySelector('[data-link-ukloni]').onclick = () => kraj(() => naredba('unlink'));
    link.querySelector('[data-link-odustani]').onclick = () => kraj();
    link.oncancel = (e) => { e.preventDefault(); kraj(); };
    link.showModal();
    if (ima) polje.focus(); else link.querySelector('[data-link-odustani]').focus();
  }

  for (const a of alati) {
    a.addEventListener('mousedown', (e) => e.preventDefault()); // označeni tekst ostaje označen
    a.addEventListener('click', () => {
      if (!uTekstu(getSelection().anchorNode)) tekst.focus();
      ALATI[a.dataset.alat]();
      stanjeAlata();
    });
  }
  document.addEventListener('selectionchange', () => { if (!okvir.hidden && !uLinku) stanjeAlata(); });
  tekst.addEventListener('input', izmijenjeno);
  // Lijepi se samo tekst; svaki red postaje poseban pasus.
  tekst.addEventListener('paste', (e) => {
    e.preventDefault();
    const redovi = (e.clipboardData.getData('text/plain') || '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    if (redovi.length < 2) naredba('insertText', redovi[0] || '');
    else naredba('insertHTML', redovi.map((r) => `<p>${escapeHtml(r)}</p>`).join(''));
  });
  tekst.addEventListener('drop', (e) => e.preventDefault());
  tekst.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  // Kad se izađe iz teksta, prikaže se tačno ono što je spremljeno.
  tekst.addEventListener('blur', () => {
    if (uLinku || document.activeElement === tekst) return;
    if (tekst.innerHTML !== uHtml(sada.blokovi, kontakt)) crtaj();
  });
  dugme.addEventListener('click', () => {
    okvir.hidden = !okvir.hidden;
    dugme.setAttribute('aria-expanded', String(!okvir.hidden));
    dugme.textContent = okvir.hidden ? 'Uredi tekst' : 'Zatvori uređivanje';
    if (!okvir.hidden) tekst.focus({ preventScroll: true });
  });
  naredba('defaultParagraphSeparator', 'p');

  return {
    postavi(objavljena, spremljena) { naStranici = objavljena; sada = spremljena || objavljena; crtaj(); prikaziDatum(); },
    osvjeziKontakt() {
      tekst.querySelectorAll('[data-email]').forEach((a) => { a.textContent = kontakt().email; });
      tekst.querySelectorAll('[data-telefon]').forEach((a) => { a.textContent = kontakt().telefon1; });
    },
  };
}
