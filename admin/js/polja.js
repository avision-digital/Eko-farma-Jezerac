/*
 * Ponašanje polja za unos, zajedničko za CRM i admin:
 * 1. strelicama na tastaturi se prelazi iz polja u polje, kao u Accessu;
 * 2. polje s padajućom listom ili kalendarom ima strelicu na desnoj strani, istu kao izbornik (izbor.js);
 * 3. tekstualna polja rastu s tekstom, a dugačak tekst u jednom redu može se pomjerati prstom (mobitel).
 */

/* ---------- 1. Kretanje strelicama ---------- */

const POLJA = 'input, textarea, button.izbor';
// Tabela Finansija, kalkulator, filteri i liste imaju svoje strelice.
const SVOJE = '.editor, .kalk, .meni, .combo-list, .kal-pop';
const BEZ = new Set(['radio', 'range', 'file', 'hidden', 'button', 'submit', 'color']);
const prihvata = (el) => el.matches(POLJA) && !el.disabled && !el.matches(':disabled') && !(el.tagName === 'INPUT' && BEZ.has(el.type)) && !el.closest(SVOJE);
const vidi = (el) => el.getClientRects().length > 0;

let bezListe = false;
// Polje je fokusirano strelicom: lista i kalendar se tada ne otvaraju sami (inače bi preuzeli strelice gore i dole).
export const fokusBezListe = () => bezListe;
export function fokusirajBezListe(el) { bezListe = true; try { el.focus(); } finally { bezListe = false; } }

function udji(el, naprijed) {
  fokusirajBezListe(el);
  if (el.tagName === 'TEXTAREA') { const n = naprijed ? 0 : el.value.length; el.setSelectionRange(n, n); } else if (el.tagName === 'INPUT' && el.type !== 'checkbox') el.select();
  el.scrollIntoView({ block: 'nearest' });
}

// Najbliže polje u redu iznad ili ispod: prvo ona koja se vodoravno preklapaju s ovim poljem.
function uRedu(polja, od, dole) {
  const a = od.getBoundingClientRect();
  let naj = null;
  let najOcjena = Infinity;
  for (const el of polja) {
    if (el === od) continue;
    const b = el.getBoundingClientRect();
    const dy = dole ? b.top - a.bottom : a.top - b.bottom;
    if (dy < -4) continue;
    const dx = Math.max(0, b.left - a.right, a.left - b.right);
    const ocjena = Math.max(0, dy) + dx * 3 + Math.abs(b.left - a.left) / 1000;
    if (ocjena < najOcjena) { najOcjena = ocjena; naj = el; }
  }
  return naj;
}

function naStrelicu(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const t = e.target;
  if (!(t instanceof Element) || !prihvata(t)) return;
  const naprijed = e.key === 'ArrowDown' || e.key === 'ArrowRight';
  const vodoravno = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
  const tekst = t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox');
  if (tekst && (vodoravno || t.tagName === 'TEXTAREA')) {
    // Iz teksta se izlazi tek s kraja (ili početka), ili dok je cijeli označen, kao odmah po ulasku u polje.
    const n = t.value.length;
    const [s, k] = t.selectionStart === null ? [n ? -1 : 0, n ? -1 : 0] : [t.selectionStart, t.selectionEnd]; // e-mail polje ne kaže gdje je kursor
    const sve = vodoravno && s === 0 && k === n;
    if (!sve && !(s === k && s === (naprijed ? n : 0))) return;
  }
  const okvir = t.closest('dialog') || document;
  const polja = [...okvir.querySelectorAll(POLJA)].filter((el) => prihvata(el) && vidi(el));
  const cilj = vodoravno ? polja[polja.indexOf(t) + (naprijed ? 1 : -1)] : uRedu(polja, t, naprijed);
  if (!cilj) return;
  e.preventDefault();
  udji(cilj, naprijed);
}

/* ---------- 2. Strelica na polju s listom ---------- */

const ZONA = 36; // px od desne ivice koji pripadaju strelici
// stanje: { otvoreno(), otvori(), zatvori() }
export function strelicaPolja(input, { otvoreno, otvori, zatvori }) {
  input.classList.add('s-listom');
  const naStrelici = (e) => e.clientX > input.getBoundingClientRect().right - ZONA;
  input.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !naStrelici(e)) return;
    e.preventDefault();
    if (otvoreno()) { zatvori(); return; }
    if (document.activeElement !== input) fokusirajBezListe(input);
    otvori();
  }, true);
  input.addEventListener('click', (e) => { if (e.detail && naStrelici(e)) e.stopImmediatePropagation(); }, true);
  input.addEventListener('mousemove', (e) => { input.style.cursor = naStrelici(e) ? 'pointer' : ''; });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'F4' && !(e.altKey && e.key === 'ArrowDown')) return;
    e.preventDefault();
    if (!otvoreno()) otvori();
  });
}

/* ---------- 3. Tekst koji je veći od polja ---------- */

export function rastegni(t) {
  if (t.tagName !== 'TEXTAREA' || !vidi(t)) return;
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
}
export const rastegniSve = (okvir = document) => okvir.querySelectorAll('textarea.input').forEach(rastegni);

// Prst vodoravno preko polja pomjera tekst u njemu; uspravno se i dalje skrola stranica (touch-action u admin.css).
function pomjeranjePrstom() {
  let d = null;
  const kraj = () => { d = null; };
  document.addEventListener('pointerdown', (e) => {
    d = null;
    if (e.pointerType === 'mouse') return;
    // Zaključana polja (fiskalizovana faktura) ne primaju događaj, pa se traže po mjestu dodira.
    const t = [e.target, ...document.elementsFromPoint(e.clientX, e.clientY)].find((x) => x?.tagName === 'INPUT');
    if (t && t.scrollWidth > t.clientWidth + 1) d = { t, x: e.clientX, od: t.scrollLeft };
  }, { passive: true, capture: true });
  document.addEventListener('pointermove', (e) => { if (d) d.t.scrollLeft = d.od - (e.clientX - d.x); }, { passive: true, capture: true });
  document.addEventListener('pointerup', kraj, true);
  document.addEventListener('pointercancel', kraj, true);
}

export function ukljuciPolja() {
  document.addEventListener('keydown', naStrelicu);
  document.addEventListener('input', (e) => { if (e.target.matches?.('textarea.input')) rastegni(e.target); });
  let sirina = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== sirina) { sirina = window.innerWidth; rastegniSve(); } });
  pomjeranjePrstom();
}
