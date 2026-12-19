/*
 * Tabela troškova: ista kao kontinuirana forma "troskovi" u Accessu.
 * Iste kolone istim redom, filteri iznad kolona, upis direktno u red (novi red je uvijek na dnu),
 * zbirovi ispod, padajuće liste s dopunjavanjem za opis, konto, dobavljača i način isplate.
 * Svaka izmjena polja odmah se sprema; dugmadi nema.
 */
import { POLJA, noviRed, noviId, mjesecOd } from './podaci.js';
import { prikaziDatum, unesiDatum, danasIso, fiksno, broj, unesiBroj, escapeHtml, like } from './format.js';

const ROW = 30;
const mul = (a, b) => (a == null || b == null ? null : a * b);
const sub = (a, b) => (a == null || b == null ? null : a - b);

// Kolone tačno redom kao u Accessu (po položaju na formi), s istim formatima.
export const KOLONE = [
  // w = udio u širini ekrana, min = najmanja širina u px (da stanu datum i zbirovi u podnožju).
  { k: 'datum', naslov: 'Datum', w: 82, min: 72, tip: 'datum' },
  { k: 'bdk', naslov: 'Broj r/n', w: 130, min: 70, tip: 'tekst', max: 50 },
  { k: 'opis', naslov: 'Opis', w: 190, min: 100, tip: 'combo', max: 200 },
  { k: 'pr', naslov: 'PR', w: 40, min: 36, tip: 'tekst', max: 5 },
  { k: 'kol', naslov: 'Količina', w: 66, min: 62, tip: 'broj', prikaz: broj },
  { k: 'jm', naslov: 'JM', w: 46, min: 40, tip: 'tekst', max: 50 },
  { k: 'cjn', naslov: 'Cijena', w: 72, min: 60, tip: 'broj', prikaz: fiksno },
  { k: 'iznos', naslov: 'Iznos', w: 86, min: 90, tip: 'racun', racun: (r) => mul(r.cjn, r.kol), prikaz: fiksno, zbir: true },
  { k: 'isplata', naslov: 'Plaćeno', w: 86, min: 90, tip: 'broj', prikaz: fiksno, zbir: true },
  { k: 'nije', naslov: 'Nije plaćeno', w: 86, min: 86, tip: 'racun', racun: (r) => sub(mul(r.cjn, r.kol), r.isplata), prikaz: fiksno, zbir: true },
  { k: 'tdk', naslov: 'Konto', w: 130, min: 84, tip: 'combo', max: 50 },
  { k: 'dob', naslov: 'Dobavljač', w: 180, min: 96, tip: 'combo', max: 50 },
  { k: 'nisp', naslov: 'Način isplate', w: 104, min: 72, tip: 'combo', max: 50 },
  { k: 'iz1', naslov: 'Iz pazara', w: 84, min: 88, tip: 'broj', prikaz: fiksno, zbir: true },
  { k: 'iz2', naslov: 'Iz kredita', w: 84, min: 80, tip: 'broj', prikaz: fiksno, zbir: true },
  { k: 'iz3', naslov: 'Iz zajma', w: 84, min: 80, tip: 'broj', prikaz: fiksno, zbir: true },
];
const UREDIVE = KOLONE.map((c, i) => (c.tip === 'racun' ? -1 : i)).filter((i) => i >= 0);
const vrijednost = (r, c) => (c.racun ? c.racun(r) : r[c.k]);
const tekstCelije = (r, c) => {
  const v = vrijednost(r, c);
  if (c.tip === 'datum') return prikaziDatum(v);
  if (c.prikaz) return c.prikaz(v);
  return v ?? '';
};

// Filteri iz Accessa (do_filter): datum od/do, konto/PR/opis "like", broj/dobavljač/način "sadrži".
const FILTERI = [
  { k: 'datumOd', kolona: 'datum', red: 0, naslov: 'od' },
  { k: 'datumDo', kolona: 'datum', red: 1, naslov: 'do' },
  { k: 'bdk', kolona: 'bdk', red: 1, nacin: 'sadrzi' },
  { k: 'opis', kolona: 'opis', red: 1, nacin: 'like' },
  { k: 'pr', kolona: 'pr', red: 1, nacin: 'like' },
  { k: 'tdk', kolona: 'tdk', red: 1, nacin: 'like', lista: true },
  { k: 'dob', kolona: 'dob', red: 1, nacin: 'sadrzi', lista: true },
  { k: 'nisp', kolona: 'nisp', red: 1, nacin: 'sadrzi', lista: true },
];

/* ---------- Padajuća lista s dopunjavanjem (combo iz Accessa, AutoExpand) ---------- */

class Combo {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'combo-list';
    this.el.hidden = true;
    this.el.setAttribute('role', 'listbox');
    document.body.append(this.el);
    this.items = [];
    this.shown = [];
    this.active = -1;
    this.el.addEventListener('mousedown', (e) => {
      const li = e.target.closest('li');
      if (!li) return;
      e.preventDefault();
      this.pick(this.shown[Number(li.dataset.i)]);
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
          input.value = typed + hit.slice(typed.length);
          input.setSelectionRange(typed.length, hit.length);
        }
      }
      this.show(typed);
    };
    input.addEventListener('input', this.onInput);
  }

  detach() {
    if (this.input) this.input.removeEventListener('input', this.onInput);
    this.input = null;
    this.close();
  }

  show(typed = '') {
    if (!this.input) return;
    const t = typed.toLowerCase();
    const starts = this.items.filter((x) => x.toLowerCase().startsWith(t));
    const rest = t ? this.items.filter((x) => !x.toLowerCase().startsWith(t) && x.toLowerCase().includes(t)) : [];
    this.shown = [...starts, ...rest].slice(0, 200);
    if (!this.shown.length) { this.close(); return; }
    this.el.innerHTML = `<ul>${this.shown.map((x, i) => `<li role="option" data-i="${i}">${escapeHtml(x)}</li>`).join('')}</ul>`;
    this.active = t ? 0 : -1;
    this.mark();
    const r = this.input.getBoundingClientRect();
    this.el.style.left = `${Math.round(r.left)}px`;
    this.el.style.minWidth = `${Math.round(Math.max(r.width, 160))}px`;
    const below = window.innerHeight - r.bottom;
    this.el.hidden = false;
    const h = Math.min(this.el.scrollHeight, 260);
    this.el.style.top = below < h + 8 && r.top > h ? `${Math.round(r.top - h - 4)}px` : `${Math.round(r.bottom + 2)}px`;
  }

  mark() {
    [...this.el.querySelectorAll('li')].forEach((li, i) => li.classList.toggle('is-active', i === this.active));
    this.el.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }

  close() { this.el.hidden = true; this.active = -1; }
  get isOpen() { return !this.el.hidden; }

  pick(value) {
    if (!this.input || value == null) return;
    this.input.value = value;
    this.close();
    this.onPick?.(value);
  }

  // Vraća true ako je taster obradila lista.
  handleKey(e) {
    if (!this.input) return false;
    if ((e.altKey && e.key === 'ArrowDown') || e.key === 'F4') { e.preventDefault(); this.show(''); this.active = Math.max(0, this.shown.indexOf(this.input.value)); this.mark(); return true; }
    if (!this.isOpen) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); this.active = Math.min(this.shown.length - 1, this.active + 1); this.mark(); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); this.active = Math.max(0, this.active - 1); this.mark(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); this.close(); return true; }
    if ((e.key === 'Enter' || e.key === 'Tab') && this.active >= 0) { this.input.value = this.shown[this.active]; this.close(); return false; }
    return false;
  }
}

/* ---------- Tabela ---------- */

export function napraviTabelu({ grid, wrap, pozadina, status, potvrdi, brojac }) {
  const combo = new Combo();
  let svi = [];
  let prikaz = [];
  const novi = { id: null, novi: true, ...noviRed() };
  const filteri = {};
  const liste = { opis: [], tdk: [], dob: [], nisp: [] };
  let aktivno = null; // { red, kol }
  let original = '';
  let selektovan = null;
  let pomjeram = false;
  let cekaju = 0;

  // Kolone popune širinu ekrana, bez horizontalnog skrola; skrol se pojavi tek ispod zbira najmanjih širina.
  // --skala (admin.css) smanji najmanje širine na manjim ekranima, zajedno sa slovima.
  const cols = `22px ${KOLONE.map((c) => `minmax(calc(${c.min}px * var(--skala)), ${c.w}fr)`).join(' ')}`;
  grid.style.setProperty('--cols', cols);
  grid.style.minWidth = `calc(22px + ${KOLONE.reduce((s, c) => s + c.min, 0)}px * var(--skala))`;
  grid.innerHTML = `
    <div class="g-head" role="rowgroup">
      <div class="g-row" role="row"><div class="g-cell sel"></div>${KOLONE.map((c) => `<div class="g-cell ${c.tip === 'broj' || c.tip === 'racun' ? 'num' : ''}" role="columnheader">${c.naslov}</div>`).join('')}</div>
      ${[0, 1].map((red) => `<div class="g-row g-filter" role="row"><div class="g-cell sel"></div>${KOLONE.map((c) => {
        const f = FILTERI.find((x) => x.kolona === c.k && x.red === red);
        return `<div class="g-cell">${f ? `<input data-filter="${f.k}" autocomplete="off" aria-label="Filter: ${c.naslov}${f.naslov ? ` ${f.naslov}` : ''}" placeholder="${f.naslov || ''}">` : ''}</div>`;
      }).join('')}</div>`).join('')}
    </div>
    <div class="g-body" role="rowgroup" data-body></div>
    <div class="g-foot" role="rowgroup"><div class="g-row" role="row" data-foot></div></div>`;
  const body = grid.querySelector('[data-body]');
  const foot = grid.querySelector('[data-foot]');
  const head = grid.querySelector('.g-head');
  const editor = document.createElement('input');
  editor.className = 'editor';
  editor.autocomplete = 'off';
  editor.spellcheck = false;

  const postaviStatus = (t, greska = false) => status(t, greska);

  /* ----- Podaci, filter, redoslijed ----- */

  const poredaj = (a, b) => (a.datum || '').localeCompare(b.datum || '') || (a.rb ?? Infinity) - (b.rb ?? Infinity) || String(a.id).localeCompare(String(b.id));

  function osvjeziListe() {
    for (const k of Object.keys(liste)) {
      liste[k] = [...new Set(svi.map((r) => r[k]).filter((v) => v != null && v !== ''))].sort((a, b) => a.localeCompare(b, 'bs'));
    }
  }

  function prolaziFilter(r) {
    if (filteri.datumOd && !(r.datum && r.datum >= filteri.datumOd)) return false;
    if (filteri.datumDo && !(r.datum && r.datum <= filteri.datumDo)) return false;
    for (const f of FILTERI) {
      const q = filteri[f.k];
      if (!q || !f.nacin) continue;
      const v = r[f.kolona] ?? '';
      if (f.nacin === 'sadrzi' ? !like(`*${q}*`).test(v) : !like(q).test(v)) return false;
    }
    return true;
  }

  function primijeniFilter({ naDno = true } = {}) {
    prikaz = svi.filter(prolaziFilter).sort(poredaj);
    prikaz.push(novi);
    aktivno = null;
    selektovan = null;
    combo.detach();
    editor.remove();
    body.style.height = `${prikaz.length * ROW}px`;
    grid.setAttribute('aria-rowcount', String(prikaz.length));
    zbirovi();
    crtaj();
    brojac(`Prikazano ${prikaz.length - 1} od ${svi.length} redova`);
    if (naDno) requestAnimationFrame(() => aktiviraj(prikaz.length - 1, 0));
  }

  function zbirovi() {
    const sume = {};
    for (const c of KOLONE) if (c.zbir) sume[c.k] = 0;
    for (const r of prikaz) {
      if (r.novi) continue;
      for (const c of KOLONE) if (c.zbir) { const v = vrijednost(r, c); if (v != null) sume[c.k] += v; }
    }
    foot.innerHTML = `<div class="g-cell sel"></div>${KOLONE.map((c) => `<div class="g-cell num">${c.zbir ? fiksno(sume[c.k]) : ''}</div>`).join('')}`;
  }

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
      if (aktivno && aktivno.red === i && aktivno.kol === ci) klase.push('is-active');
      return `<div class="${klase.join(' ')}" data-c="${ci}" role="gridcell">${r.novi ? '' : escapeHtml(tekstCelije(r, c))}</div>`;
    }).join('');
    return `<div class="${cls.join(' ')}" style="top:${i * ROW}px" data-i="${i}" role="row" aria-rowindex="${i + 1}"><div class="g-cell sel" data-c="-1" title="Označi red"></div>${celije}</div>`;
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
    });
  });

  function pokazi(i) {
    const headH = head.offsetHeight;
    const footH = foot.offsetHeight;
    const top = headH + i * ROW;
    if (top < wrap.scrollTop + headH) wrap.scrollTop = top - headH;
    else if (top + ROW > wrap.scrollTop + wrap.clientHeight - footH) wrap.scrollTop = top + ROW - wrap.clientHeight + footH;
  }

  /* ----- Uređivanje ----- */

  function vrijednostZaUnos(r, c) {
    if (r.novi) return '';
    const v = r[c.k];
    if (c.tip === 'datum') return prikaziDatum(v);
    if (c.tip === 'broj') return broj(v);
    return v ?? '';
  }

  function aktiviraj(i, ci, { oznaci = true } = {}) {
    if (i < 0 || i >= prikaz.length) return;
    const c = KOLONE[ci];
    if (!c || c.tip === 'racun') return;
    pomjeram = true;
    combo.detach();
    aktivno = { red: i, kol: ci };
    selektovan = null;
    pokazi(i);
    crtaj();
    original = vrijednostZaUnos(prikaz[i], c);
    editor.value = original;
    editor.maxLength = c.max || 40;
    editor.inputMode = c.tip === 'broj' ? 'decimal' : 'text';
    editor.setAttribute('aria-label', c.naslov);
    editor.classList.remove('is-error');
    if (c.tip === 'combo') combo.attach(editor, liste[c.k]);
    editor.focus({ preventScroll: true });
    if (oznaci) editor.select();
    pomjeram = false;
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
    zbirovi();
    brojac(`Prikazano ${prikaz.length - 1} od ${svi.length} redova`);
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

  editor.addEventListener('keydown', (e) => {
    if (combo.handleKey(e)) return;
    const c = aktivno && KOLONE[aktivno.kol];
    if (e.key === 'Tab') { e.preventDefault(); pomjeri(0, e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); pomjeri(0, 1); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); pomjeri(1, 0); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); pomjeri(-1, 0); return; }
    if (e.key === 'PageDown') { e.preventDefault(); pomjeri(15, 0); return; }
    if (e.key === 'PageUp') { e.preventDefault(); pomjeri(-15, 0); return; }
    if (e.key === 'Escape') { e.preventDefault(); editor.value = original; editor.classList.remove('is-error'); editor.select(); postaviStatus(''); return; }
    // Ctrl+' : vrijednost istog polja iz reda iznad (kao u Accessu)
    if (e.ctrlKey && (e.key === "'" || e.key === '"' || e.code === 'Quote')) {
      e.preventDefault();
      const gore = prikaz[aktivno.red - 1];
      if (gore) { editor.value = vrijednostZaUnos(gore, c); editor.select(); }
      return;
    }
    // Ctrl+; : današnji datum
    if (e.ctrlKey && (e.key === ';' || e.code === 'Semicolon') && c?.tip === 'datum') {
      e.preventDefault();
      editor.value = prikaziDatum(danasIso());
      editor.select();
    }
  });

  editor.addEventListener('blur', () => {
    if (pomjeram) return;
    setTimeout(() => { if (document.activeElement !== editor) { combo.close(); potvrdiPolje(); } }, 0);
  });

  body.addEventListener('mousedown', (e) => {
    const cell = e.target.closest('.g-cell');
    const row = e.target.closest('.g-row');
    if (!cell || !row || cell.contains(editor)) return;
    const i = Number(row.dataset.i);
    const ci = Number(cell.dataset.c);
    if (ci === -1) {
      e.preventDefault();
      if (!potvrdiPolje()) return;
      if (prikaz[i].novi) return;
      combo.detach();
      editor.remove();
      aktivno = null;
      selektovan = i;
      crtaj();
      grid.focus({ preventScroll: true });
      return;
    }
    if (KOLONE[ci].tip === 'racun') { e.preventDefault(); return; }
    e.preventDefault();
    if (!potvrdiPolje()) return;
    aktiviraj(i, ci);
  });

  grid.tabIndex = -1;
  grid.addEventListener('keydown', async (e) => {
    if (e.target !== grid || selektovan === null) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const r = prikaz[selektovan];
      const opis = [prikaziDatum(r.datum), r.opis, r.dob].filter(Boolean).join(', ');
      if (!(await potvrdi('Brisanje', `Obrisati ovaj red? ${opis}`))) { grid.focus(); return; }
      svi = svi.filter((x) => x !== r);
      prikaz = prikaz.filter((x) => x !== r);
      body.style.height = `${prikaz.length * ROW}px`;
      selektovan = null;
      zbirovi();
      crtaj();
      brojac(`Prikazano ${prikaz.length - 1} od ${svi.length} redova`);
      postaviStatus('Brišem…');
      try {
        await (r._red || Promise.resolve());
        if (r._mjesec) await pozadina.obrisiRed({ id: r.id, mjesec: r._mjesec });
        postaviStatus('Obrisano');
      } catch (err) { console.error(err); postaviStatus('Brisanje nije uspjelo', true); }
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      selektovan = Math.max(0, Math.min(prikaz.length - 2, selektovan + (e.key === 'ArrowDown' ? 1 : -1)));
      pokazi(selektovan);
      crtaj();
    }
  });

  /* ----- Filteri ----- */

  const filterCombo = new Combo();
  head.querySelectorAll('[data-filter]').forEach((input) => {
    const f = FILTERI.find((x) => x.k === input.dataset.filter);
    let t = 0;
    const primijeni = () => {
      let v = input.value.trim();
      if (f.kolona === 'datum' && v) {
        const p = unesiDatum(v);
        if (p.greska) { input.classList.add('is-error'); return; }
        v = p.vrijednost;
      }
      input.classList.remove('is-error');
      if ((filteri[f.k] || '') === (v || '')) return;
      filteri[f.k] = v || '';
      input.closest('.g-cell').classList.toggle('is-active', !!v);
      primijeniFilter();
      postaviStatus(Object.values(filteri).some(Boolean) ? 'Filter uključen' : '');
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(primijeni, f.kolona === 'datum' ? 700 : 350); });
    input.addEventListener('change', () => { clearTimeout(t); primijeni(); });
    input.addEventListener('focus', () => { if (f.lista) filterCombo.attach(input, liste[f.k], () => { clearTimeout(t); primijeni(); }); });
    input.addEventListener('blur', () => filterCombo.detach());
    input.addEventListener('keydown', (e) => {
      if (filterCombo.input === input && filterCombo.handleKey(e)) return;
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); primijeni(); }
      if (e.key === 'Escape') { input.value = ''; clearTimeout(t); primijeni(); }
    });
  });

  window.addEventListener('beforeunload', (e) => {
    potvrdiPolje();
    if (cekaju > 0) { e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('resize', () => crtaj());

  return {
    postavi(redovi) {
      svi = redovi.map((r) => ({ ...r, _mjesec: mjesecOd(r.datum) }));
      osvjeziListe();
      primijeniFilter();
    },
    redovi: () => svi,
    potvrdiPolje,
    fokus: () => { if (aktivno) aktiviraj(aktivno.red, aktivno.kol); },
  };
}
