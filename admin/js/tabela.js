/*
 * Tabela troškova: ista kao kontinuirana forma "troskovi" u Accessu.
 * Iste kolone istim redom, padajući filter ispod naslova svake kolone, upis direktno u red (novi red je uvijek na dnu),
 * zbirovi u karticama tačno ispod svojih kolona (red zalijepljen za dno tabele), liste s dopunjavanjem za opis, konto, dobavljača, način isplate i vrstu,
 * kalendar za datum. Svaka izmjena polja odmah se sprema; dugmadi za spremanje nema.
 */
import { POLJA, noviRed, noviId, mjesecOd } from './podaci.js';
import { KOLONE, kolona, otvoreno, vrijednost, tekstCelije, vrstaOd, vrstaNaziv, VRSTE, VRSTA_OZNAKA } from './kolone.js';
import { rasporedi, objasnjenje, objasnjenjeTekst } from './podmirenje.js';
import { FilterMeni, samoDug, prazanFilter, provjera, aktivan, opisFiltera } from './filteri.js';
import { KalendarPolje } from './kalendar.js';
import { KALK_IKONA } from './kalkulator.js';
import { prikaziDatum, unesiDatum, broj, km, cijeli, unesiBroj, escapeHtml } from './format.js';

export { KOLONE } from './kolone.js';

const ROW = 30;
const UREDIVE = KOLONE.map((c, i) => (c.tip === 'racun' ? -1 : i)).filter((i) => i >= 0);
// Polja od kojih zavisi koja je stavka podmirena uplatom iz drugog reda.
const ZA_PODMIRENJE = new Set(['datum', 'pr', 'kol', 'cjn', 'isplata', 'dob']);
const LISTA = (c) => c.tip === 'combo' || c.tip === 'vrsta';

/* ---------- Padajuća lista s dopunjavanjem (combo iz Accessa, AutoExpand) ---------- */

class Combo {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'combo-list u-tabeli';
    this.el.hidden = true;
    this.el.setAttribute('role', 'listbox');
    document.body.append(this.el);
    this.items = [];
    this.shown = [];
    this.active = -1;
    this.el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const li = e.target.closest('li');
      if (li) this.pick(this.shown[Number(li.dataset.i)]);
    });
  }

  attach(input, items, onPick) {
    this.detach();
    this.input = input;
    this.items = items;
    this.onPick = onPick;
    this.onInput = (e) => {
      // AutoExpand: dopuni do prve vrijednosti koja počinje upisanim tekstom, a dopunu označi.
      const typed = input.value;
      if (e.inputType && e.inputType.startsWith('insert') && typed && input.selectionStart === typed.length) {
        const hit = this.items.find((x) => x.toLowerCase().startsWith(typed.toLowerCase()));
        if (hit && hit.length > typed.length) {
          input.value = hit;
          input.setSelectionRange(typed.length, hit.length);
        }
      }
      this.show(typed);
    };
    input.addEventListener('input', this.onInput);
  }

  detach() {
    if (this.input) this.input.removeEventListener('input', this.onInput);
    this.close();
    this.input = null;
  }

  // Cijela lista (klik na polje), s označenom trenutnom vrijednošću.
  showAll() {
    if (!this.input) return;
    this.show('');
    this.active = this.shown.indexOf(this.input.value);
    this.mark();
  }

  show(typed = '') {
    if (!this.input) return;
    const t = typed.toLowerCase();
    const starts = this.items.filter((x) => x.toLowerCase().startsWith(t));
    const rest = t ? this.items.filter((x) => !x.toLowerCase().startsWith(t) && x.toLowerCase().includes(t)) : [];
    this.shown = [...starts, ...rest].slice(0, 300);
    if (!this.shown.length) { this.close(); return; }
    this.el.innerHTML = `<ul>${this.shown.map((x, i) => `<li role="option" data-i="${i}">${escapeHtml(x)}</li>`).join('')}</ul>`;
    this.active = t ? 0 : -1;
    this.mark();
    const r = this.input.getBoundingClientRect();
    this.el.style.left = `${Math.round(r.left)}px`;
    this.el.style.width = `${r.width}px`; // tačno koliko i ćelija
    this.input.classList.add('is-otvoren');
    const below = window.innerHeight - r.bottom;
    this.el.hidden = false;
    const h = Math.min(this.el.scrollHeight, 260);
    this.el.style.top = below < h + 8 && r.top > h ? `${Math.round(r.top - h - 4)}px` : `${Math.round(r.bottom + 2)}px`;
  }

  mark() {
    [...this.el.querySelectorAll('li')].forEach((li, i) => li.classList.toggle('is-active', i === this.active));
    this.el.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }

  close() { this.el.hidden = true; this.active = -1; this.input?.classList.remove('is-otvoren'); }
  get isOpen() { return !this.el.hidden; }

  pick(value) {
    if (!this.input || value == null) return;
    this.input.value = value;
    this.close();
    this.onPick?.(value);
  }

  // Vraća true ako je taster obradila lista.
  handleKey(e) {
    if (!this.input || !this.isOpen) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); this.active = Math.min(this.shown.length - 1, this.active + 1); this.mark(); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); this.active = Math.max(0, this.active - 1); this.mark(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); this.close(); return true; }
    if ((e.key === 'Enter' || e.key === 'Tab') && this.active >= 0) { this.input.value = this.shown[this.active]; this.close(); return false; }
    return false;
  }
}

/* ---------- Tabela ---------- */

/* ---------- Dno tabele: zbirovi ---------- */

// Kartice su šire od kolona, ali strelica svake je ispod njene kolone: dno ima isti raspored kolona kao redovi, a kartica
// ćoškom zađe u svoju kolonu (admin.css, --cosak). Zato se ne raziđu ni na jednoj širini, ni kad se tabela pomjera u stranu.
// Prazan prostor lijevo popune kalkulator, broj stavki i dugmad za filter.
function dnoHtml() {
  const kartica = (k, naziv = kolona(k).naslov) => `<span class="zb zb-kol zb-${k}" data-k="${k}"><small>${naziv}</small><b data-zb="${k}"></b></span>`;
  // Redni broj kolone u rasporedu: prva je siva (22px), pa je za dva veći.
  const n = (k) => KOLONE.findIndex((c) => c.k === k) + 2;
  const blok = (klasa, od, doK, sadrzaj) => `<div class="zb-blok ${klasa}" role="gridcell" style="grid-column: ${od ? n(od) : 1} / ${n(doK) + 1}">${sadrzaj}</div>`;
  return `<div class="g-foot" data-zbirovi role="rowgroup" aria-label="Zbirovi prikazanih stavki"><div class="g-row" role="row">
      <div class="zb-kalk-mjesto" role="gridcell"><button type="button" class="zb-kalk" data-kalk title="Kalkulator" aria-label="Kalkulator" aria-expanded="false">${KALK_IKONA}<span>Kalkulator</span></button></div>
      ${blok('zb-lijevo', null, 'cjn', `<span class="zb zb-stavki"><small>Stavki</small><b data-zb="n"></b></span><span class="zb-akcije" data-zb-akcije></span>${kartica('iznos', 'Ukupan iznos')}`)}
      ${blok('zb-tri', 'iznos', 'nije', kartica('isplata'))}
      ${blok('zb-sredina', 'tdk', 'nisp', kartica('nije') + kartica('iz1'))}
      ${blok('zb-par', 'iz1', 'iz3', kartica('iz2') + kartica('iz3'))}
      ${KOLONE.filter((c) => c.zbir).map((c) => `<i class="zb-strelica zb-${c.k}" style="grid-column: ${n(c.k)}" aria-hidden="true"></i>`).join('')}
    </div><span class="zb-mjera" data-mjera aria-hidden="true"></span></div>`;
}

export function napraviTabelu({ grid, wrap, zaglavlje, pozadina, status, potvrdi, naAnalizu }) {
  const combo = new Combo();
  const kalendar = new KalendarPolje();
  const meni = new FilterMeni();
  let svi = [];
  let prikaz = [];
  const novi = { id: null, novi: true, ...noviRed() };
  const filteri = {};
  const liste = { opis: [], tdk: [], dob: [], nisp: [], pr: Object.values(VRSTE) };
  let aktivno = null; // { red, kol }
  let original = '';
  let selektovan = null;
  let pomjeram = false;
  let cekaju = 0;

  // Kolone popune širinu ekrana, bez horizontalnog skrola; skrol se pojavi tek ispod zbira najmanjih širina.
  // --skala (admin.css) smanji najmanje širine na manjim ekranima, zajedno sa slovima.
  // --sire je 1 na ekranima od 1340px: tada se dodaje "sire".
  // --mob je 1 na mobitelu: tada vrijede širine "mob" (tabela se tamo ionako skrola u stranu).
  const najmanje = (c) => `calc((${c.min}px + ${(c.mob ?? c.min) - c.min}px * var(--mob)) * var(--skala) + ${c.sire ?? 0}px * var(--sire))`;
  const cols = `22px ${KOLONE.map((c) => `minmax(${najmanje(c)}, ${c.w}fr)`).join(' ')}`;
  grid.style.setProperty('--cols', cols);
  const zbir = (f) => KOLONE.reduce((s, c) => s + f(c), 0);
  grid.style.minWidth = `calc(22px + (${zbir((c) => c.min)}px + ${zbir((c) => (c.mob ?? c.min) - c.min)}px * var(--mob)) * var(--skala) + ${zbir((c) => c.sire ?? 0)}px * var(--sire))`;
  grid.innerHTML = `
    <div class="g-head" role="rowgroup">
      <div class="g-row g-titles" role="row"><div class="g-cell sel"></div>${KOLONE.map((c) => `<div class="g-cell" role="columnheader">${c.naslov}</div>`).join('')}</div>
      <div class="g-row g-filter" role="row"><div class="g-cell sel"></div>${KOLONE.map((c) => `<div class="g-cell"><button type="button" class="f-btn" data-filter="${c.k}" aria-haspopup="dialog" aria-label="Filter: ${c.naslov}" title="Filter: ${c.naslov}"><span>Sve</span></button></div>`).join('')}</div>
    </div>
    <div class="g-body" role="rowgroup" data-body></div>
    ${dnoHtml()}
    <div class="g-sjaj" data-sjaj aria-hidden="true"></div>`;
  const body = grid.querySelector('[data-body]');
  const head = grid.querySelector('.g-head');
  const dno = grid.querySelector('[data-zbirovi]');
  const sjaj = grid.querySelector('[data-sjaj]');
  const editor = document.createElement('input');
  editor.className = 'editor';
  editor.autocomplete = 'off';
  editor.spellcheck = false;

  const redMeni = document.createElement('div');
  redMeni.className = 'meni meni-red';
  redMeni.hidden = true;
  redMeni.innerHTML = '<button type="button" data-obrisi><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5"/></svg>Obriši red</button>';
  document.body.append(redMeni);

  // Klik na narandžasti ostatak duga (filter "Veće od 0"): koja je uplata pokrila ostalo.
  const uplataMeni = document.createElement('div');
  uplataMeni.className = 'meni meni-uplata';
  uplataMeni.hidden = true;
  uplataMeni.setAttribute('role', 'status');
  document.body.append(uplataMeni);

  // Obavijest poslije brisanja, s dugmetom Vrati.
  const VRATI_IKONA = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  const obavijest = document.createElement('div');
  obavijest.className = 'vrati-obavijest';
  obavijest.setAttribute('role', 'status');
  obavijest.innerHTML = `<span data-vrati-tekst></span><button type="button" data-vrati>${VRATI_IKONA}Vrati</button>`;
  document.body.append(obavijest);
  let obavijestTimer = 0;
  const obrisani = []; // obrisani redovi dok je CRM otvoren; Vrati vraća zadnji

  // Mobitel / tablet (dodir): polje se ne otvara samo, Enter završava unos.
  const naDodir = () => window.matchMedia('(pointer: coarse)').matches;

  const postaviStatus = (t, greska = false) => status(t, greska);

  /* ----- Podaci, filter, redoslijed ----- */

  const poredaj = (a, b) => (a.datum || '').localeCompare(b.datum || '') || (a.rb ?? Infinity) - (b.rb ?? Infinity) || String(a.id).localeCompare(String(b.id));
  const sortiraj = (niz) => [...new Set(niz.filter((v) => v != null && v !== ''))].sort((a, b) => a.localeCompare(b, 'bs'));

  function osvjeziListe() {
    for (const k of ['opis', 'tdk', 'dob', 'nisp']) liste[k] = sortiraj(svi.map((r) => r[k]));
  }

  function primijeniFilter({ naDno = true } = {}) {
    const prolazi = provjera(Object.values(filteri));
    prikaz = svi.filter(prolazi).sort(poredaj);
    prikaz.push(novi);
    aktivno = null;
    selektovan = null;
    sakrijRedMeni();
    combo.detach();
    kalendar.zatvori();
    editor.remove();
    body.style.height = `${prikaz.length * ROW}px`;
    grid.setAttribute('aria-rowcount', String(prikaz.length));
    zbirovi();
    crtaj();
    // Na mobitelu se polje ne otvara samo (tastatura bi prekrila tabelu): tabela samo ode na dno.
    if (naDno && !naDodir()) requestAnimationFrame(() => aktiviraj(prikaz.length - 1, 0));
    else requestAnimationFrame(() => { wrap.scrollTop = wrap.scrollHeight; crtaj(); });
  }

  // "Nije plaćeno" je kao u Accessu, a uz filter "Veće od 0" pokazuje koliko je stvarno ostalo za platiti.
  const dug = (c) => c.k === 'nije' && samoDug(filteri.nije);
  const iznosCelije = (r, c) => (dug(c) ? otvoreno(r) : vrijednost(r, c));
  const tekst = (r, c) => (dug(c) ? c.prikaz(otvoreno(r)) : tekstCelije(r, c));
  const dioDuga = (r, c) => dug(c) && !r.novi && !!objasnjenje(r);

  const siroko = window.matchMedia('(min-width: 1024px)');
  siroko.addEventListener('change', () => { zbirovi(); if (Object.keys(filteri).length) postaviStatus(siroko.matches ? '' : 'Filter uključen'); });
  function zbirovi() {
    const sume = {};
    for (const c of KOLONE) if (c.zbir) sume[c.k] = 0;
    for (const r of prikaz) {
      if (r.novi) continue;
      for (const c of KOLONE) if (c.zbir) { const v = iznosCelije(r, c); if (v != null) sume[c.k] += v; }
    }
    const n = prikaz.length - 1;
    const filtrirano = Object.keys(filteri).length > 0;
    dno.querySelector('[data-zb="n"]').textContent = filtrirano ? `${cijeli(n)} od ${cijeli(svi.length)}` : cijeli(n);
    for (const [k, v] of Object.entries(sume)) {
      const el = dno.querySelector(`[data-zb="${k}"]`);
      el.textContent = km(v);
      el.parentElement.title = `${kolona(k).naslov}, zbir prikazanih stavki: ${km(v)} KM`;
    }
    // Dugmad za filter: na računaru u zaglavlju (blizu filtera, a dno ostaje samo za zbirove), na užem ekranu uz broj stavki.
    const gore = siroko.matches;
    const zaFilter = (klasa) => `<button type="button" class="${klasa}" data-analiza title="Analitika za ovo">Analitika<span class="zb-duze"> za ovo</span></button><button type="button" class="${klasa} ${klasa}-x" data-ponisti-sve title="Poništi filtere">Poništi<span class="zb-krace"> filtere</span></button>`;
    zaglavlje.innerHTML = gore && filtrirano ? zaFilter('bar-btn') : '';
    zaglavlje.hidden = !gore || !filtrirano;
    dno.querySelector('[data-zb-akcije]').innerHTML = `
      ${obrisani.length ? `<button type="button" class="zb-btn zb-btn-vrati" data-vrati title="Vrati zadnji obrisani red" aria-label="Vrati obrisano">${VRATI_IKONA}<span>Vrati<span class="zb-duze"> obrisano</span>${obrisani.length > 1 ? ` (${obrisani.length})` : ''}</span></button>` : ''}
      ${!gore && filtrirano ? zaFilter('zb-btn') : ''}`;
    dno.classList.toggle('ima-obrisano', filtrirano && obrisani.length > 0); // na užem ekranu kraći natpisi
    izmjeri();
    uklopi();
  }

  // Sve kartice imaju istu veličinu cifara: najveću s kojom svaki zbir stane u svoju karticu.
  // Pamti se najveća širina, da se cifre ne povećavaju i smanjuju sa svakim filterom.
  const najsire = {};
  function izmjeri() {
    const mjera = dno.querySelector('[data-mjera]');
    for (const c of KOLONE) {
      if (!c.zbir) continue;
      mjera.textContent = dno.querySelector(`[data-zb="${c.k}"]`).textContent;
      najsire[c.k] = Math.max(najsire[c.k] || 0, mjera.getBoundingClientRect().width / 100);
    }
  }
  function uklopi() {
    dno.style.setProperty('--zb-sir', `${dno.querySelector('.zb-kol.zb-isplata').getBoundingClientRect().width}px`); // Ukupan iznos je iste širine
    let vel = 17;
    for (const c of KOLONE) {
      if (!c.zbir || !najsire[c.k]) continue;
      const kartica = dno.querySelector(`[data-zb="${c.k}"]`).parentElement;
      const st = getComputedStyle(kartica);
      const mjesta = kartica.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      if (mjesta > 0) vel = Math.min(vel, mjesta / najsire[c.k]);
    }
    dno.style.setProperty('--zb-vel', `${Math.max(9, Math.floor(vel * 10) / 10)}px`);
  }
  new ResizeObserver(uklopi).observe(dno);
  // Kad se tabela pomjeri u stranu (mobitel), uz kalkulator se pojavi sjena.
  wrap.addEventListener('scroll', () => dno.classList.toggle('je-pomjeren', wrap.scrollLeft > 2), { passive: true });
  document.fonts?.ready.then(() => { for (const k of Object.keys(najsire)) delete najsire[k]; izmjeri(); uklopi(); });

  // Miš na kartici: cijela njena kolona se blago istakne.
  const istakni = (kartica) => {
    sjaj.classList.toggle('is-on', !!kartica);
    if (!kartica) return;
    const naslov = head.querySelectorAll('.g-titles .g-cell')[KOLONE.findIndex((c) => c.k === kartica.dataset.k) + 1];
    sjaj.style.left = `${naslov.offsetLeft}px`;
    sjaj.style.width = `${naslov.offsetWidth}px`;
  };
  dno.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') istakni(e.target.closest('.zb-kol')); });
  dno.addEventListener('pointerleave', () => istakni(null));

  const naDugme = (e) => {
    if (e.target.closest('[data-ponisti-sve]')) {
      for (const k of Object.keys(filteri)) delete filteri[k];
      osvjeziFilterDugmad();
      primijeniFilter();
      postaviStatus('');
    } else if (e.target.closest('[data-analiza]')) {
      potvrdiPolje();
      naAnalizu?.(Object.values(filteri).map((f) => structuredClone(f)));
    } else if (e.target.closest('[data-vrati]')) {
      vratiObrisano();
    }
  };
  dno.addEventListener('click', naDugme);
  zaglavlje.addEventListener('click', naDugme);

  /* ----- Crtanje vidljivih redova ----- */

  function redHtml(i) {
    const r = prikaz[i];
    const cls = ['g-row', i % 2 ? 'odd' : 'even'];
    if (r.novi) cls.push('is-new');
    if (aktivno && aktivno.red === i) cls.push('is-current');
    if (selektovan === i) cls.push('is-selected');
    if (r._cuva) cls.push('is-saving');
    if (r._greska) cls.push('is-error');
    const celije = KOLONE.map((c, ci) => {
      const klase = ['g-cell'];
      if (c.tip === 'broj' || c.tip === 'racun') klase.push('num');
      if (c.tip === 'racun') klase.push('calc');
      const veza = dioDuga(r, c);
      if (veza) klase.push('dio-duga');
      if (c.tip === 'vrsta' && !r.novi) klase.push(`vrsta-${vrstaOd(r.pr) || 'x'}`);
      if (aktivno && aktivno.red === i && aktivno.kol === ci) klase.push('is-active');
      return `<div class="${klase.join(' ')}" data-c="${ci}" role="gridcell"${veza ? ` title="${escapeHtml(objasnjenjeTekst(r))}"` : ''}>${r.novi ? '' : escapeHtml(tekst(r, c))}</div>`;
    }).join('');
    return `<div class="${cls.join(' ')}" style="top:${i * ROW}px" data-i="${i}" role="row" aria-rowindex="${i + 1}"><div class="g-cell sel" data-c="-1" title="${r.novi ? 'Novi red' : 'Klik: opcije reda (Obriši red)'}"></div>${celije}</div>`;
  }

  // Izračunate ćelije vidljivih redova poslije izmjene, bez ponovnog crtanja reda koji se uređuje.
  function osvjeziRacun() {
    body.querySelectorAll('.g-row').forEach((el) => {
      const r = prikaz[Number(el.dataset.i)];
      if (!r || r.novi) return;
      KOLONE.forEach((c, ci) => {
        if (c.tip !== 'racun') return;
        const celija = el.querySelector(`[data-c="${ci}"]`);
        celija.textContent = tekst(r, c);
        if (c.k !== 'nije') return;
        const veza = dioDuga(r, c);
        celija.classList.toggle('dio-duga', veza);
        if (veza) celija.title = objasnjenjeTekst(r); else celija.removeAttribute('title');
      });
    });
  }

  function crtaj() {
    const headH = head.offsetHeight;
    const from = Math.max(0, Math.floor((wrap.scrollTop - headH) / ROW) - 8);
    const to = Math.min(prikaz.length, Math.ceil((wrap.scrollTop + wrap.clientHeight) / ROW) + 8);
    let html = '';
    for (let i = from; i < to; i += 1) html += redHtml(i);
    body.innerHTML = html;
    if (aktivno) {
      const cell = body.querySelector(`[data-i="${aktivno.red}"] [data-c="${aktivno.kol}"]`);
      if (cell) { cell.textContent = ''; cell.append(editor); }
    }
  }

  let okvir = 0;
  wrap.addEventListener('scroll', () => {
    cancelAnimationFrame(okvir);
    okvir = requestAnimationFrame(() => {
      const fokus = document.activeElement === editor;
      crtaj();
      if (fokus && editor.isConnected) editor.focus({ preventScroll: true });
      combo.close();
      kalendar.zatvori();
      sakrijRedMeni();
    });
  });

  function pokazi(i) {
    const headH = head.offsetHeight;
    const top = headH + i * ROW;
    if (top < wrap.scrollTop + headH) wrap.scrollTop = top - headH;
    else if (top + ROW > wrap.scrollTop + wrap.clientHeight - dno.offsetHeight) wrap.scrollTop = top + ROW - wrap.clientHeight + dno.offsetHeight;
  }

  /* ----- Uređivanje ----- */

  function vrijednostZaUnos(r, c) {
    if (r.novi) return '';
    const v = r[c.k];
    if (c.tip === 'datum') return prikaziDatum(v);
    if (c.tip === 'broj') return broj(v);
    if (c.tip === 'vrsta') return vrstaNaziv(v);
    return v ?? '';
  }

  // Klik mišem otvara kalendar (datum) ili cijelu listu (opis, vrsta, konto, dobavljač, način isplate).
  function otvoriPomoc() {
    if (!aktivno) return;
    const c = KOLONE[aktivno.kol];
    if (c.tip === 'datum') {
      const p = unesiDatum(editor.value);
      kalendar.otvori(editor, p.vrijednost || null, (v) => {
        editor.value = prikaziDatum(v);
        kalendar.zatvori();
        potvrdiPolje();
        editor.focus({ preventScroll: true });
        editor.select();
      });
    } else if (LISTA(c)) combo.showAll();
  }

  function aktiviraj(i, ci, { oznaci = true, mis = false } = {}) {
    if (i < 0 || i >= prikaz.length) return;
    const c = KOLONE[ci];
    if (!c || c.tip === 'racun') return;
    pomjeram = true;
    combo.detach();
    kalendar.zatvori();
    sakrijRedMeni();
    aktivno = { red: i, kol: ci };
    selektovan = null;
    pokazi(i);
    crtaj();
    original = vrijednostZaUnos(prikaz[i], c);
    editor.value = original;
    editor.maxLength = c.max || 40;
    editor.inputMode = c.tip === 'broj' ? 'decimal' : 'text';
    editor.enterKeyHint = naDodir() ? 'done' : 'next';
    editor.setAttribute('aria-label', c.naslov);
    editor.classList.remove('is-error');
    editor.classList.toggle('s-listom', c.tip === 'datum' || LISTA(c));
    if (LISTA(c)) combo.attach(editor, liste[c.k]);
    editor.focus({ preventScroll: true });
    if (oznaci) editor.select();
    pomjeram = false;
    if (mis) otvoriPomoc();
  }

  // Sprema polje koje se uređuje. Vraća false ako vrijednost nije ispravna (kao Access, ne pušta dalje).
  function potvrdiPolje() {
    if (!aktivno) return true;
    const c = KOLONE[aktivno.kol];
    const r = prikaz[aktivno.red];
    if (editor.value === original) return true;
    let v;
    if (c.tip === 'datum') {
      const p = unesiDatum(editor.value);
      if (p.greska) { greska(p.greska); return false; }
      v = p.vrijednost;
    } else if (c.tip === 'broj') {
      const p = unesiBroj(editor.value);
      if (p.greska) { greska(p.greska); return false; }
      v = p.vrijednost;
    } else if (c.tip === 'vrsta') {
      const t = editor.value.trim();
      const nova = t ? vrstaOd(t) : null;
      if (t && !nova) { greska('Vrsta je Prihod ili Rashod'); return false; }
      editor.value = nova ? VRSTE[nova] : '';
      // Ista vrsta: oznaka iz Accessa (npr. pbd) ostaje kakva jeste.
      if (!r.novi && nova === vrstaOd(r.pr) && (nova || r.pr == null)) { original = editor.value; return true; }
      v = nova ? VRSTA_OZNAKA[nova] : null;
    } else {
      v = editor.value === '' ? null : editor.value;
    }
    let red = r;
    if (r.novi) {
      red = { ...noviRed(), id: noviId() };
      svi.push(red);
      prikaz.splice(prikaz.length - 1, 0, red);
      body.style.height = `${prikaz.length * ROW}px`;
    }
    red[c.k] = v;
    original = editor.value;
    if (c.tip === 'combo' && v && !liste[c.k].includes(v)) liste[c.k] = [...liste[c.k], v].sort((a, b) => a.localeCompare(b, 'bs'));
    spremi(red);
    if (ZA_PODMIRENJE.has(c.k)) rasporedi(svi);
    osvjeziRacun();
    zbirovi();
    return true;
  }

  function greska(poruka) {
    editor.classList.add('is-error');
    postaviStatus(poruka, true);
    editor.focus();
    editor.select();
  }

  const cisto = (r) => {
    const o = { id: r.id };
    if (r.rb != null) o.rb = r.rb;
    for (const k of POLJA) o[k] = r[k] ?? null;
    return o;
  };

  // Spremanje reda: izmjene istog reda idu jedna za drugom, da se ne preteknu.
  function spremi(r) {
    r._n = (r._n || 0) + 1;
    r._cuva = true;
    cekaju += 1;
    postaviStatus('Spremam…');
    osvjeziRed(r);
    r._red = (r._red || Promise.resolve()).then(async () => {
      try {
        await pozadina.spremiRed(cisto(r), r._mjesec);
        r._mjesec = mjesecOd(r.datum);
        r._greska = false;
      } catch (e) {
        r._greska = true;
        console.error(e);
        postaviStatus('Nije spremljeno, provjerite internet', true);
      } finally {
        r._n -= 1;
        r._cuva = r._n > 0;
        cekaju -= 1;
        if (cekaju === 0 && !svi.some((x) => x._greska)) postaviStatus('Spremljeno');
        osvjeziRed(r);
      }
    });
  }

  function osvjeziRed(r) {
    const i = prikaz.indexOf(r);
    const el = body.querySelector(`[data-i="${i}"]`);
    if (!el) return;
    el.classList.toggle('is-saving', !!r._cuva);
    el.classList.toggle('is-error', !!r._greska);
    const vrsta = el.querySelector(`[data-c="${KOLONE.findIndex((c) => c.tip === 'vrsta')}"]`);
    if (vrsta) {
      vrsta.classList.remove('vrsta-p', 'vrsta-r', 'vrsta-x');
      vrsta.classList.add(`vrsta-${vrstaOd(r.pr) || 'x'}`);
    }
  }

  function pomjeri(dRed, dKol) {
    if (!aktivno) return;
    if (!potvrdiPolje()) return;
    let { red, kol } = aktivno;
    if (dKol) {
      let pos = UREDIVE.indexOf(kol) + dKol;
      if (pos >= UREDIVE.length) { pos = 0; red += 1; }
      if (pos < 0) { pos = UREDIVE.length - 1; red -= 1; }
      kol = UREDIVE[pos];
    }
    red = Math.max(0, Math.min(prikaz.length - 1, red + dRed));
    aktiviraj(red, kol);
  }

  // Kretanje kroz tabelu kao u Accessu: Tab i Enter sljedeće polje, strelice gore-dole, Esc vraća vrijednost.
  // Strelice lijevo-desno: susjedno polje kad je cijeli tekst označen (kao pri ulasku u polje)
  // ili je kursor na početku / kraju teksta; inače pomjeraju kursor u tekstu.
  editor.addEventListener('keydown', (e) => {
    if (combo.handleKey(e)) return;
    if (e.key === 'Tab') { e.preventDefault(); pomjeri(0, e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (naDodir()) zatvoriUredjivanje(); else pomjeri(0, 1); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); pomjeri(1, 0); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); pomjeri(-1, 0); return; }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const desno = e.key === 'ArrowRight';
      const n = editor.value.length;
      const s = editor.selectionStart ?? 0;
      const k = editor.selectionEnd ?? n;
      if ((s === 0 && k === n) || (desno ? s === n : k === 0)) { e.preventDefault(); pomjeri(0, desno ? 1 : -1); return; }
    }
    if (e.key === 'PageDown') { e.preventDefault(); pomjeri(15, 0); return; }
    if (e.key === 'PageUp') { e.preventDefault(); pomjeri(-15, 0); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (kalendar.otvoren) { kalendar.zatvori(); return; }
      editor.value = original;
      editor.classList.remove('is-error');
      editor.select();
      postaviStatus('');
    }
  });

  editor.addEventListener('input', () => {
    if (!kalendar.otvoren) return;
    const p = unesiDatum(editor.value);
    if (p.vrijednost) kalendar.kal.postavi(p.vrijednost);
  });

  // Ponovni klik u polje koje se već uređuje otvori kalendar ili listu.
  // Klik na strelicu otvorenog polja zatvori listu.
  editor.addEventListener('mousedown', (e) => {
    if (!aktivno) return;
    const c = KOLONE[aktivno.kol];
    if (editor.classList.contains('is-otvoren') && e.clientX > editor.getBoundingClientRect().right - 16) { e.preventDefault(); combo.close(); kalendar.zatvori(); return; }
    if ((c.tip === 'datum' && !kalendar.otvoren) || (LISTA(c) && !combo.isOpen)) setTimeout(otvoriPomoc, 0);
  });

  // Završi uređivanje: vrijednost se spremi, polje i tastatura se zatvore.
  function zatvoriUredjivanje() {
    if (!aktivno || !potvrdiPolje()) return;
    combo.detach();
    kalendar.zatvori();
    aktivno = null;
    editor.blur();
    editor.remove();
    crtaj();
  }

  // Na mobitelu dodir bilo gdje van polja (osim druge ćelije, liste i kalendara) zatvori polje i tastaturu.
  document.addEventListener('click', (e) => {
    if (!naDodir() || !aktivno || !editor.isConnected) return;
    if (e.target === editor || e.target.closest('.g-body .g-cell, .combo-list, .kal-pop')) return;
    zatvoriUredjivanje();
  });

  editor.addEventListener('blur', () => {
    if (pomjeram) return;
    setTimeout(() => {
      if (document.activeElement !== editor) { combo.close(); kalendar.zatvori(); potvrdiPolje(); }
    }, 0);
  });

  /* ----- Označavanje i brisanje reda ----- */

  function oznaciRed(i) {
    if (!potvrdiPolje()) return false;
    if (prikaz[i].novi) return false;
    combo.detach();
    kalendar.zatvori();
    editor.remove();
    aktivno = null;
    selektovan = i;
    crtaj();
    grid.focus({ preventScroll: true });
    return true;
  }

  function pokaziRedMeni(x, y) {
    redMeni.hidden = false;
    const w = redMeni.offsetWidth;
    const h = redMeni.offsetHeight;
    redMeni.style.left = `${Math.round(Math.min(x, window.innerWidth - w - 8))}px`;
    redMeni.style.top = `${Math.round(Math.min(y, window.innerHeight - h - 8))}px`;
  }
  function sakrijRedMeni() { redMeni.hidden = true; uplataMeni.hidden = true; }

  function pokaziUplatu(r, celija) {
    const o = objasnjenje(r);
    if (!o) return;
    const redak = ([t, n], klasa = '') => `<p${klasa}><span>${escapeHtml(t)}</span><b>${km(n)} KM</b></p>`;
    uplataMeni.innerHTML = `<strong>${o.naslov}</strong>${o.redovi.map((x) => redak(x)).join('')}${redak(o.kraj, ' class="kraj"')}`;
    uplataMeni.hidden = false;
    const c = celija.getBoundingClientRect();
    const h = uplataMeni.offsetHeight;
    uplataMeni.style.left = `${Math.round(Math.max(8, Math.min(c.right - uplataMeni.offsetWidth, window.innerWidth - uplataMeni.offsetWidth - 8)))}px`;
    uplataMeni.style.top = `${Math.round(c.bottom + 4 + h > window.innerHeight - 8 ? c.top - h - 4 : c.bottom + 4)}px`;
  }

  document.addEventListener('mousedown', (e) => {
    if (!redMeni.hidden && !redMeni.contains(e.target)) redMeni.hidden = true;
    if (!uplataMeni.hidden && !uplataMeni.contains(e.target)) uplataMeni.hidden = true;
  }, true);
  document.addEventListener('keydown', () => { uplataMeni.hidden = true; }, true);
  redMeni.addEventListener('click', () => { sakrijRedMeni(); if (selektovan !== null) obrisi(selektovan); });

  async function obrisi(i) {
    const r = prikaz[i];
    if (!r || r.novi) return;
    const opis = [prikaziDatum(r.datum), r.opis, r.dob].filter(Boolean).join(', ');
    if (!(await potvrdi('Brisanje', `Obrisati ovaj red? ${opis}`))) { grid.focus(); return; }
    svi = svi.filter((x) => x !== r);
    rasporedi(svi);
    prikaz = prikaz.filter((x) => x !== r);
    body.style.height = `${prikaz.length * ROW}px`;
    selektovan = null;
    zbirovi();
    crtaj();
    postaviStatus('Brišem…');
    // Brisanje čeka da se završe ranija spremanja reda; vraćanje (spremi) čeka brisanje.
    const brisanje = (r._red || Promise.resolve()).then(() => (r._mjesec ? pozadina.obrisiRed({ id: r.id, mjesec: r._mjesec }) : null));
    r._red = brisanje.catch(() => {});
    obrisani.push(r);
    zbirovi();
    pokaziObavijest(`Red obrisan${opis ? `: ${opis}` : ''}`);
    try {
      await brisanje;
      if (obrisani.includes(r)) postaviStatus('Obrisano');
    } catch (err) { console.error(err); postaviStatus('Brisanje nije uspjelo', true); }
  }

  function pokaziObavijest(tekst) {
    clearTimeout(obavijestTimer);
    obavijest.querySelector('[data-vrati-tekst]').textContent = tekst;
    obavijest.classList.add('is-on');
    obavijestTimer = setTimeout(sakrijObavijest, 12000);
  }
  function sakrijObavijest() { clearTimeout(obavijestTimer); obavijest.classList.remove('is-on'); }
  obavijest.querySelector('[data-vrati]').addEventListener('click', () => vratiObrisano());

  // Vraća zadnji obrisani red: isti red (isti id i redni broj) ponovo se upiše u bazu.
  function vratiObrisano() {
    const r = obrisani.pop();
    sakrijObavijest();
    if (!r) return;
    if (!potvrdiPolje()) { obrisani.push(r); return; }
    r._mjesec = null;
    r._greska = false;
    svi.push(r);
    rasporedi(svi);
    if (provjera(Object.values(filteri))(r)) {
      prikaz = prikaz.filter((x) => !x.novi);
      prikaz.push(r);
      prikaz.sort(poredaj);
      prikaz.push(novi);
    }
    combo.detach();
    kalendar.zatvori();
    editor.remove();
    aktivno = null;
    const i = prikaz.indexOf(r);
    selektovan = i >= 0 ? i : null;
    body.style.height = `${prikaz.length * ROW}px`;
    grid.setAttribute('aria-rowcount', String(prikaz.length));
    if (i >= 0) pokazi(i);
    spremi(r);
    zbirovi();
    crtaj();
    grid.focus({ preventScroll: true });
    postaviStatus(i >= 0 ? 'Red vraćen' : 'Red vraćen (sakriven filterom)');
  }

  // Ctrl+Z (van polja za unos) vraća zadnji obrisani red.
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z' || !obrisani.length) return;
    const t = document.activeElement;
    if (t && (t.matches('input, textarea, select, [contenteditable]') || t.closest('dialog[open], .kalk'))) return;
    if (!grid.offsetParent) return;
    e.preventDefault();
    vratiObrisano();
  });

  body.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const cell = e.target.closest('.g-cell');
    const row = e.target.closest('.g-row');
    if (!cell || !row || cell.contains(editor)) return;
    const i = Number(row.dataset.i);
    const ci = Number(cell.dataset.c);
    e.preventDefault();
    if (ci === -1) {
      // Položaj se uzima prije oznaciRed: crtaj() zamijeni redove, pa ćelija više nije na stranici.
      const rc = cell.getBoundingClientRect();
      if (oznaciRed(i)) pokaziRedMeni(rc.right + 4, rc.top - 2);
      return;
    }
    if (KOLONE[ci].tip === 'racun') {
      if (dug(KOLONE[ci]) && !prikaz[i].novi && potvrdiPolje()) pokaziUplatu(prikaz[i], cell);
      return;
    }
    if (!potvrdiPolje()) return;
    aktiviraj(i, ci, { mis: true });
  });

  // Desni klik na red: isti meni (Obriši red), kao u Accessu.
  body.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.g-row');
    if (!row) return;
    e.preventDefault();
    if (oznaciRed(Number(row.dataset.i))) pokaziRedMeni(e.clientX + 2, e.clientY + 2);
  });

  grid.tabIndex = -1;
  grid.addEventListener('keydown', (e) => {
    if (e.target !== grid || selektovan === null) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); sakrijRedMeni(); obrisi(selektovan); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sakrijRedMeni();
      selektovan = Math.max(0, Math.min(prikaz.length - 2, selektovan + (e.key === 'ArrowDown' ? 1 : -1)));
      pokazi(selektovan);
      crtaj();
    }
  });

  /* ----- Filteri: padajući meni ispod naslova svake kolone ----- */

  function osvjeziFilterDugmad() {
    head.querySelectorAll('[data-filter]').forEach((b) => {
      const c = KOLONE.find((x) => x.k === b.dataset.filter);
      const f = filteri[c.k];
      const tekst = f ? opisFiltera(f) : 'Sve';
      b.querySelector('span').textContent = tekst;
      b.classList.toggle('is-on', !!f);
      b.title = f ? `${c.naslov}: ${tekst}` : `Filter: ${c.naslov}`;
    });
  }

  head.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    if (meni.otvoren && meni.sidro === b) { meni.zatvori(); return; }
    potvrdiPolje();
    const k = b.dataset.filter;
    const ostali = provjera(Object.values(filteri).filter((f) => f.k !== k));
    b.classList.add('is-open');
    meni.otvori({
      sidro: b,
      filter: filteri[k] || prazanFilter(k),
      redovi: svi.filter(ostali),
      onChange: (f) => {
        if (aktivan(f)) filteri[k] = f; else delete filteri[k];
        osvjeziFilterDugmad();
        primijeniFilter({ naDno: false });
        postaviStatus(Object.keys(filteri).length && !siroko.matches ? 'Filter uključen' : ''); // na računaru to govore dugmad u zaglavlju
      },
      onClose: () => b.classList.remove('is-open'),
    });
  });

  window.addEventListener('beforeunload', (e) => {
    potvrdiPolje();
    if (cekaju > 0) { e.preventDefault(); e.returnValue = ''; }
  });
  // Na mobitelu tastatura mijenja samo visinu: liste i kalendar tada ostaju otvoreni.
  let sirinaProzora = window.innerWidth;
  // Kad se tastatura skloni (npr. tipka nazad na mobitelu), uređivanje se zatvori da se tastatura ne vrati.
  const visinaEkrana = () => Math.round(window.visualViewport?.height ?? window.innerHeight);
  let najnizaVisina = visinaEkrana();
  const tastaturaSklonjena = () => {
    const v = visinaEkrana();
    if (!naDodir() || !aktivno || !editor.isConnected || window.innerWidth !== sirinaProzora) { najnizaVisina = v; return false; }
    najnizaVisina = Math.min(najnizaVisina, v);
    return v > najnizaVisina + 100;
  };
  window.visualViewport?.addEventListener('resize', () => { if (tastaturaSklonjena()) zatvoriUredjivanje(); });
  window.addEventListener('resize', () => {
    if (tastaturaSklonjena()) zatvoriUredjivanje();
    const fokus = document.activeElement === editor;
    // Tastatura smanji tabelu: red koji se uređuje ostaje vidljiv.
    if (fokus && aktivno) pokazi(aktivno.red);
    crtaj();
    if (fokus && editor.isConnected) editor.focus({ preventScroll: true });
    if (window.innerWidth === sirinaProzora) return;
    sirinaProzora = window.innerWidth;
    kalendar.zatvori();
    combo.close();
    sakrijRedMeni();
  });

  return {
    postavi(redovi) {
      svi = redovi.map((r) => ({ ...r, _mjesec: mjesecOd(r.datum) }));
      rasporedi(svi);
      osvjeziListe();
      primijeniFilter();
    },
    redovi: () => svi,
    potvrdiPolje,
    fokus: () => { if (aktivno && !naDodir()) aktiviraj(aktivno.red, aktivno.kol); },
  };
}
