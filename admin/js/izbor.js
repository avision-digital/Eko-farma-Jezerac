/*
 * Vlastiti padajući meni umjesto onog iz preglednika. <select> ostaje u stranici, skriven, kao izvor podataka:
 * ostatak koda i dalje čita njegovu vrijednost i sluša "change", a na ekranu je dugme s listom u bojama farme.
 * Otvara se klikom, Enterom, razmakom, F4 ili Alt i strelicom dole. U otvorenoj listi: strelice, Home, End, Enter, Esc i prvo slovo.
 * Dok je zatvorena, strelice vode na susjedno polje (polja.js).
 */
const STRELICA = '<svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1.5 1.5 6 6l4.5-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let lista = null;
let otvoren = null; // { sel, btn, opcije, aktivna }
let brojac = 0;

function napraviListu() {
  lista = document.createElement('ul');
  lista.className = 'combo-list izbor-lista';
  lista.id = 'izbor-lista';
  lista.setAttribute('role', 'listbox');
  lista.hidden = true;
  document.body.append(lista);
  lista.addEventListener('mousedown', (e) => e.preventDefault()); // fokus ostaje na dugmetu
  lista.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) izaberi(Number(li.dataset.i)); });
  lista.addEventListener('mousemove', (e) => { const li = e.target.closest('li'); if (li) oznaci(Number(li.dataset.i), false); });
  document.addEventListener('pointerdown', (e) => { if (otvoren && !lista.contains(e.target) && !otvoren.btn.contains(e.target)) zatvori(); }, true);
  window.addEventListener('scroll', (e) => { if (otvoren && e.target !== lista) smjesti(); }, { passive: true, capture: true });
  window.addEventListener('resize', zatvori);
}

function smjesti() {
  const r = otvoren.btn.getBoundingClientRect();
  if (!otvoren.btn.isConnected || r.bottom < 0 || r.top > window.innerHeight) { zatvori(); return; }
  lista.style.width = `${r.width}px`; // tačno koliko i dugme
  lista.style.left = `${r.left}px`;
  const gore = window.innerHeight - r.bottom < lista.offsetHeight + 12 && r.top > lista.offsetHeight + 12;
  lista.style.top = `${gore ? r.top - lista.offsetHeight - 6 : r.bottom + 6}px`;
}

function oznaci(i, skrol = true) {
  otvoren.aktivna = i;
  [...lista.children].forEach((li, n) => li.classList.toggle('is-active', n === i));
  const li = lista.children[i];
  if (!li) return;
  otvoren.btn.setAttribute('aria-activedescendant', li.id);
  if (skrol) li.scrollIntoView({ block: 'nearest' });
}

function zatvori() {
  if (!otvoren) return;
  otvoren.btn.setAttribute('aria-expanded', 'false');
  otvoren.btn.removeAttribute('aria-activedescendant');
  otvoren = null;
  lista.hidden = true;
}

function izaberi(i) {
  const { sel, opcije } = otvoren;
  const o = opcije[i];
  zatvori();
  if (!o || o.value === sel.value) return;
  sel.value = o.value;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

function otvori(sel, btn) {
  if (!lista) napraviListu();
  zatvori();
  // Prazna opcija je samo natpis na dugmetu (npr. "Tekstovi…").
  const opcije = [...sel.options].filter((o) => o.value !== '');
  if (!opcije.length) return;
  otvoren = { sel, btn, opcije, aktivna: -1 };
  lista.setAttribute('aria-label', btn.getAttribute('aria-label') || btn.labels?.[0]?.textContent || '');
  lista.innerHTML = '';
  opcije.forEach((o, i) => {
    const li = document.createElement('li');
    li.id = `izbor-o${i}`;
    li.dataset.i = i;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(o.value === sel.value));
    li.textContent = o.textContent;
    lista.append(li);
  });
  lista.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  smjesti();
  oznaci(Math.max(0, opcije.findIndex((o) => o.value === sel.value)));
}

function tipka(e, sel, btn) {
  const moj = otvoren?.btn === btn;
  if (!moj) {
    if (e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); otvori(sel, btn); }
    return;
  }
  const n = otvoren.opcije.length;
  const i = otvoren.aktivna;
  const na = { ArrowDown: Math.min(n - 1, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: n - 1 }[e.key];
  if (na !== undefined) { e.preventDefault(); oznaci(na); return; }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); izaberi(i); return; }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zatvori(); return; }
  if (e.key === 'Tab') { zatvori(); return; }
  if (e.key.length === 1) {
    const slovo = e.key.toLocaleLowerCase('bs');
    const red = [...otvoren.opcije.keys()].map((k) => (k + i + 1) % n);
    const nadjen = red.find((k) => otvoren.opcije[k].textContent.trim().toLocaleLowerCase('bs').startsWith(slovo));
    if (nadjen !== undefined) oznaci(nadjen);
  }
}

// Svaki <select> u okviru dobije dugme s vlastitom listom.
export function ukrasiIzbore(okvir) {
  okvir.querySelectorAll('select:not([data-izbor])').forEach((sel) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `${sel.className} izbor`;
    btn.id = sel.id || `izbor-${brojac += 1}`; // natpis (label) pokazuje na dugme
    sel.removeAttribute('id');
    btn.setAttribute('role', 'combobox');
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-controls', 'izbor-lista');
    btn.setAttribute('aria-expanded', 'false');
    if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
    btn.innerHTML = `<span></span>${STRELICA}`;
    btn.hidden = sel.hidden;
    const osvjezi = () => { btn.firstChild.textContent = sel.options[sel.selectedIndex]?.textContent ?? ''; };
    sel.dataset.izbor = '';
    sel.hidden = true;
    sel.after(btn);
    osvjezi();
    sel.addEventListener('change', () => queueMicrotask(osvjezi)); // poslije ostalih koji možda vrate vrijednost
    btn.addEventListener('click', () => { if (otvoren?.btn === btn) zatvori(); else otvori(sel, btn); });
    btn.addEventListener('keydown', (e) => tipka(e, sel, btn));
    btn.addEventListener('blur', () => { if (otvoren?.btn === btn) zatvori(); });
  });
}
