/*
 * Kalkulator kao standardni Windows kalkulator: isti raspored tipki i isto ponašanje
 * (računa redom kako se kuca, ponovljeno = ponavlja zadnju operaciju, % kao u Windowsu, memorija, historija).
 * Otvara se plutajućim dugmetom u donjem desnom ćošku. Tastatura radi dok je kalkulator otvoren.
 */

const MAX_CIFARA = 16;
const ZNAK = { '+': '+', '-': '−', '*': '×', '/': '÷' };
const r16 = (n) => Number(n.toPrecision(16));

export const KALK_IKONA = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="2.5" width="15" height="19" rx="3"/><rect x="7.5" y="5.5" width="9" height="4" rx="1"/><path d="M8 12.5h.01M12 12.5h.01M16 12.5h.01M8 15.5h.01M12 15.5h.01M16 15.5h.01M8 18.5h.01M12 18.5h.01M16 18.5h.01" stroke-width="2.2"/></svg>';
const SAT = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
const KANTA = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5"/></svg>';

// Tipke istim redom kao u Windowsu (standardni način).
const TIPKE = [
  ['%', 'posto', 'fn', 'Posto'], ['CE', 'ce', 'fn', 'Obriši unos'], ['C', 'c', 'fn', 'Obriši sve'], ['⌫', 'nazad', 'fn', 'Obriši zadnju cifru'],
  ['¹/ₓ', 'reciprocno', 'fn', 'Recipročna vrijednost'], ['x²', 'kvadrat', 'fn', 'Kvadrat'], ['²√x', 'korijen', 'fn', 'Kvadratni korijen'], ['÷', '/', 'op', 'Podijeljeno'],
  ['7', '7', 'cif'], ['8', '8', 'cif'], ['9', '9', 'cif'], ['×', '*', 'op', 'Puta'],
  ['4', '4', 'cif'], ['5', '5', 'cif'], ['6', '6', 'cif'], ['−', '-', 'op', 'Minus'],
  ['1', '1', 'cif'], ['2', '2', 'cif'], ['3', '3', 'cif'], ['+', '+', 'op', 'Plus'],
  ['+/−', 'negacija', 'fn', 'Promijeni predznak'], ['0', '0', 'cif'], [',', 'zarez', 'cif', 'Decimalni zarez'], ['=', 'jednako', 'jednako', 'Jednako'],
];

// Broj u bosanskom formatu: tačka za hiljade, zarez za decimale.
function grupisi(cijeli) {
  const minus = cijeli.startsWith('-');
  const c = minus ? cijeli.slice(1) : cijeli;
  return `${minus ? '-' : ''}${c.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
function formatBroj(n) {
  if (Object.is(n, -0)) n = 0;
  const a = Math.abs(n);
  if (a !== 0 && (a >= 1e16 || a < 1e-15)) {
    const [m, e] = n.toExponential(15).split('e');
    return `${m.replace(/\.?0+$/, '').replace('.', ',')}e${e.startsWith('-') ? e : `+${e.replace('+', '')}`}`;
  }
  let t = n.toPrecision(16);
  if (t.includes('e')) t = n.toFixed(20);
  if (t.includes('.')) t = t.replace(/0+$/, '').replace(/\.$/, '');
  const [c, d] = t.split('.');
  return d ? `${grupisi(c)},${d}` : grupisi(c);
}
function formatUnos(s) {
  const [c, d] = s.split('.');
  return s.includes('.') ? `${grupisi(c)},${d}` : grupisi(c);
}

export function napraviKalkulator() {
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'kalk-fab';
  fab.title = 'Kalkulator';
  fab.setAttribute('aria-label', 'Kalkulator');
  fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = KALK_IKONA;
  fab.hidden = true;

  const el = document.createElement('section');
  el.className = 'kalk';
  el.hidden = true;
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Kalkulator');
  el.innerHTML = `
    <header class="kalk-top">
      <span class="kalk-naslov">Kalkulator</span>
      <button type="button" class="kalk-ikona" data-hist-dugme aria-pressed="false" aria-label="Historija" title="Historija">${SAT}</button>
      <button type="button" class="kalk-ikona" data-zatvori aria-label="Zatvori kalkulator" title="Zatvori">×</button>
    </header>
    <div class="kalk-ekran">
      <div class="kalk-izraz" data-izraz></div>
      <div class="kalk-broj" data-broj aria-live="polite">0</div>
    </div>
    <div class="kalk-dole">
      <div class="kalk-mem">
        <button type="button" data-k="mc" title="Obriši memoriju">MC</button>
        <button type="button" data-k="mr" title="Vrati iz memorije">MR</button>
        <button type="button" data-k="mplus" title="Dodaj u memoriju">M+</button>
        <button type="button" data-k="mminus" title="Oduzmi od memorije">M−</button>
        <button type="button" data-k="ms" title="Spremi u memoriju">MS</button>
      </div>
      <div class="kalk-tipke">${TIPKE.map(([t, k, v, opis]) => `<button type="button" class="t-${v}" data-k="${k}"${opis ? ` aria-label="${opis}" title="${opis}"` : ''}>${t}</button>`).join('')}</div>
      <div class="kalk-hist" data-hist hidden>
        <ul data-hist-lista></ul>
        <button type="button" class="kalk-ikona kalk-kanta" data-hist-obrisi aria-label="Obriši historiju" title="Obriši historiju">${KANTA}</button>
      </div>
    </div>`;
  document.body.append(el, fab);

  const $ = (s) => el.querySelector(s);
  const ekranBroj = $('[data-broj]');
  const ekranIzraz = $('[data-izraz]');

  let unos = '0'; // trenutni broj kao tekst s tačkom ("1234.5")
  let akum = null; // lijevi broj
  let op = null; // operacija na čekanju
  let izraz = '';
  let svjez = true; // sljedeća cifra počinje novi broj
  let unesen = false; // drugi broj je unesen poslije operacije
  let poslijeJednako = false;
  let zadnjiOp = null;
  let zadnjiB = null;
  let funkcija = null; // tekst funkcije u izrazu, npr. sqr(5)
  let greska = null;
  let memorija = null;
  const historija = [];

  const trenutni = () => Number(unos);
  const uTekst = (n) => { const t = String(r16(n)); return t.includes('e') ? n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '') : t; };
  const operand = (b) => funkcija || formatBroj(b);

  function sve() {
    unos = '0'; akum = null; op = null; izraz = ''; svjez = true; unesen = false;
    poslijeJednako = false; zadnjiOp = null; zadnjiB = null; funkcija = null; greska = null;
  }

  function postaviGresku(poruka, tekstIzraza) {
    greska = poruka;
    izraz = tekstIzraza;
    op = null;
    akum = null;
    svjez = true;
  }

  function izracunaj(a, o, b) {
    if (o === '/' && b === 0) return { greska: a === 0 ? 'Rezultat nije definisan' : 'Nije moguće dijeliti nulom' };
    const r = o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : a / b;
    if (!Number.isFinite(r)) return { greska: 'Prekoračenje' };
    return { r: r16(r) };
  }

  function prikaziRezultat(n) { unos = uTekst(n); }

  function cifra(d) {
    if (greska) sve();
    if (poslijeJednako) { izraz = ''; poslijeJednako = false; }
    if (svjez) { unos = d === '.' ? '0.' : d; svjez = false; } else if (d === '.') {
      if (!unos.includes('.')) unos += '.';
    } else {
      if (unos.replace(/[-.]/g, '').length >= MAX_CIFARA) return;
      unos = unos === '0' ? d : unos === '-0' ? `-${d}` : unos + d;
    }
    unesen = true;
    funkcija = null;
  }

  function operacija(o) {
    if (greska) return;
    if (op && unesen) {
      const b = trenutni();
      const z = izracunaj(akum, op, b);
      if (z.greska) { postaviGresku(z.greska, `${formatBroj(akum)} ${ZNAK[op]} ${operand(b)} ${ZNAK[o]}`); return; }
      akum = z.r;
      prikaziRezultat(z.r);
    } else if (!op) akum = trenutni();
    op = o;
    izraz = `${formatBroj(akum)} ${ZNAK[o]}`;
    svjez = true;
    unesen = false;
    poslijeJednako = false;
    funkcija = null;
  }

  function jednako() {
    if (greska) { sve(); return; }
    let a; let o; let b;
    if (op) { a = akum; o = op; b = unesen ? trenutni() : akum; } else if (zadnjiOp) { a = trenutni(); o = zadnjiOp; b = zadnjiB; } else {
      izraz = `${operand(trenutni())} =`;
      svjez = true; poslijeJednako = true; funkcija = null;
      return;
    }
    const tekst = `${op ? formatBroj(a) : (funkcija || formatBroj(a))} ${ZNAK[o]} ${op ? operand(b) : formatBroj(b)} =`;
    const z = izracunaj(a, o, b);
    if (z.greska) { postaviGresku(z.greska, tekst); return; }
    izraz = tekst;
    zadnjiOp = o;
    zadnjiB = b;
    op = null;
    akum = null;
    prikaziRezultat(z.r);
    historija.unshift({ izraz: tekst, rezultat: unos });
    if (historija.length > 50) historija.pop();
    svjez = true;
    unesen = false;
    poslijeJednako = true;
    funkcija = null;
  }

  function jednaFunkcija(vrsta) {
    if (greska) return;
    const v = trenutni();
    const unutra = funkcija || formatBroj(v);
    let r;
    let tekst;
    if (vrsta === 'reciprocno') {
      tekst = `1/(${unutra})`;
      if (v === 0) { postaviGresku('Nije moguće dijeliti nulom', tekst); return; }
      r = 1 / v;
    } else if (vrsta === 'kvadrat') { tekst = `sqr(${unutra})`; r = v * v; } else if (vrsta === 'korijen') {
      tekst = `√(${unutra})`;
      if (v < 0) { postaviGresku('Neispravan unos', tekst); return; }
      r = Math.sqrt(v);
    } else { tekst = `negate(${unutra})`; r = -v; }
    if (!Number.isFinite(r)) { postaviGresku('Prekoračenje', tekst); return; }
    funkcija = tekst;
    prikaziRezultat(r16(r));
    izraz = op ? `${formatBroj(akum)} ${ZNAK[op]} ${funkcija}` : funkcija;
    svjez = true;
    unesen = true;
    poslijeJednako = false;
  }

  function negacija() {
    if (greska) return;
    // Dok se kuca broj, samo se promijeni predznak i može se nastaviti kucati (kao u Windowsu).
    if (!svjez && !funkcija) {
      unos = unos.startsWith('-') ? unos.slice(1) : `-${unos}`;
      if (unos === '-0') unos = '0';
      unesen = true;
      return;
    }
    jednaFunkcija('negacija');
  }

  function posto() {
    if (greska) return;
    const v = trenutni();
    let r = 0;
    if (op === '+' || op === '-') r = r16((akum * v) / 100);
    else if (op) r = r16(v / 100);
    prikaziRezultat(r);
    funkcija = formatBroj(r);
    izraz = op ? `${formatBroj(akum)} ${ZNAK[op]} ${funkcija}` : funkcija;
    svjez = true;
    unesen = true;
    poslijeJednako = false;
  }

  function nazad() {
    if (greska) { sve(); return; }
    if (poslijeJednako) { izraz = ''; return; }
    if (svjez) return;
    unos = unos.slice(0, -1);
    if (unos === '' || unos === '-' || unos === '-0') unos = '0';
  }

  function ce() {
    if (greska) { sve(); return; }
    if (poslijeJednako) { izraz = ''; poslijeJednako = false; }
    unos = '0';
    svjez = false;
    unesen = true;
    funkcija = null;
  }

  function uzmiBroj(n) {
    if (greska) sve();
    if (poslijeJednako) { izraz = ''; poslijeJednako = false; }
    prikaziRezultat(n);
    svjez = true;
    unesen = true;
    funkcija = null;
  }

  function memorijaRadnja(k) {
    if (greska) return;
    if (k === 'mc') memorija = null;
    else if (k === 'mr') { if (memorija != null) uzmiBroj(memorija); } else if (k === 'ms') { memorija = trenutni(); svjez = true; } else if (k === 'mplus') { memorija = r16((memorija ?? 0) + trenutni()); svjez = true; } else if (k === 'mminus') { memorija = r16((memorija ?? 0) - trenutni()); svjez = true; }
  }

  function crtaj() {
    const tekst = greska || (svjez ? formatBroj(trenutni()) : formatUnos(unos));
    ekranBroj.textContent = tekst;
    ekranBroj.classList.toggle('is-greska', !!greska);
    const duzina = tekst.length;
    ekranBroj.style.fontSize = duzina > 11 ? `${Math.max(18, Math.round((42 * 11) / duzina))}px` : '';
    const dio = document.createElement('span');
    dio.textContent = izraz;
    ekranIzraz.replaceChildren(dio);
    ekranIzraz.title = izraz;
    el.querySelectorAll('.t-op, [data-k="posto"], [data-k="reciprocno"], [data-k="kvadrat"], [data-k="korijen"], [data-k="negacija"], [data-k="zarez"], .kalk-mem button').forEach((b) => { b.disabled = !!greska; });
    if (!greska) {
      $('[data-k="mc"]').disabled = memorija == null;
      $('[data-k="mr"]').disabled = memorija == null;
      $('[data-k="mr"]').title = memorija == null ? 'Vrati iz memorije' : `Vrati iz memorije (${formatBroj(memorija)})`;
    }
    const lista = $('[data-hist-lista]');
    lista.innerHTML = historija.length
      ? historija.map((h, i) => `<li><button type="button" data-h="${i}"><small>${h.izraz}</small><b>${formatBroj(Number(h.rezultat))}</b></button></li>`).join('')
      : '<li class="kalk-prazno">Još nema historije</li>';
    $('[data-hist-obrisi]').hidden = !historija.length;
  }

  function radnja(k) {
    if (/^\d$/.test(k)) cifra(k);
    else if (k === 'zarez') cifra('.');
    else if (ZNAK[k]) operacija(k);
    else if (k === 'jednako') jednako();
    else if (k === 'c') sve();
    else if (k === 'ce') ce();
    else if (k === 'nazad') nazad();
    else if (k === 'posto') posto();
    else if (k === 'negacija') negacija();
    else if (['reciprocno', 'kvadrat', 'korijen'].includes(k)) jednaFunkcija(k);
    else memorijaRadnja(k);
    crtaj();
  }

  function pritisni(k) {
    const b = el.querySelector(`[data-k="${k}"]`);
    if (b?.disabled) return;
    if (b) { b.classList.add('is-down'); setTimeout(() => b.classList.remove('is-down'), 110); }
    radnja(k);
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (b) { radnja(b.dataset.k); return; }
    const h = e.target.closest('[data-h]');
    if (h) {
      const s = historija[Number(h.dataset.h)];
      sve();
      unos = s.rezultat;
      izraz = s.izraz;
      poslijeJednako = true;
      historijaPrikaz(false);
      crtaj();
    }
  });
  // Tipke ne uzimaju fokus, da tastatura i dalje radi na kalkulatoru.
  el.addEventListener('mousedown', (e) => { if (e.target.closest('button')) { e.preventDefault(); el.focus({ preventScroll: true }); } });

  function historijaPrikaz(da) {
    $('[data-hist]').hidden = !da;
    $('[data-hist-dugme]').setAttribute('aria-pressed', String(da));
  }
  $('[data-hist-dugme]').addEventListener('click', () => historijaPrikaz($('[data-hist]').hidden));
  $('[data-hist-obrisi]').addEventListener('click', () => { historija.length = 0; crtaj(); });

  // Tastatura kao u Windowsu: cifre, + - * /, Enter ili =, Backspace, Esc (C), Delete (CE), %, r (1/x), q (x²), @ (√), F9 (±).
  el.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (!greska) navigator.clipboard?.writeText(formatBroj(trenutni()).replace(/\./g, '')).catch(() => {});
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const mapa = { Enter: 'jednako', '=': 'jednako', Backspace: 'nazad', Escape: 'c', Delete: 'ce', '%': 'posto', r: 'reciprocno', q: 'kvadrat', '@': 'korijen', F9: 'negacija', ',': 'zarez', '.': 'zarez', '+': '+', '-': '-', '*': '*', '/': '/' };
    const k = /^\d$/.test(e.key) ? e.key : mapa[e.key];
    if (!k) return;
    e.preventDefault();
    pritisni(k);
  });

  // Lijepljenje broja (Ctrl+V), npr. iznosa iz tabele.
  el.addEventListener('paste', (e) => {
    let t = (e.clipboardData?.getData('text') || '').trim().replace(/\s/g, '');
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = Number(t);
    if (!t || !Number.isFinite(n)) return;
    e.preventDefault();
    uzmiBroj(n);
    crtaj();
  });

  function otvori(da) {
    el.hidden = !da;
    fab.setAttribute('aria-expanded', String(da));
    fab.classList.toggle('is-open', da);
    document.querySelectorAll('[data-kalk]').forEach((b) => { b.setAttribute('aria-expanded', String(da)); b.classList.toggle('is-open', da); });
    if (da) { crtaj(); el.focus({ preventScroll: true }); }
  }
  fab.addEventListener('click', () => otvori(el.hidden));
  // U Finansijama je dugme u dnu tabele (data-kalk), jer je dolje desno kartica zadnje kolone.
  document.addEventListener('click', (e) => { if (e.target.closest('[data-kalk]')) otvori(el.hidden); });
  $('[data-zatvori]').addEventListener('click', () => {
    otvori(false);
    [fab, ...document.querySelectorAll('[data-kalk]')].find((b) => b.offsetParent || getComputedStyle(b).position === 'fixed' && b.offsetWidth)?.focus({ preventScroll: true });
  });

  crtaj();
  return {
    otvori,
    // Dugme se vidi samo kad je vlasnik prijavljen.
    vidljiv(da) { fab.hidden = !da; if (!da) otvori(false); },
  };
}
