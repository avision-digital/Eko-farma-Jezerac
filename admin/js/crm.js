/* CRM: prijava, tabovi Finansije, Fakture i Pregled, status spremanja. */
import { podaci, probniNacin } from './podaci.js';
import { napraviTabelu } from './tabela.js';
import { napraviPregled } from './pregled.js';
import { napraviFakture } from './fakture.js';
import { prijavaGreska } from './prijava.js';
import { napraviStatus, napraviPotvrdu } from './ui.js';
import { danaOd, dana, PODSJETI_DANA, folderZaKopiju, spremiKopiju, ucitajZaKopiju, porukaKopije } from './kopija.js';
import { napraviKalkulator } from './kalkulator.js';

const $ = (s) => document.querySelector(s);
const status = napraviStatus($('[data-status]'));
const potvrdi = napraviPotvrdu();

let p;
try {
  p = await podaci();
} catch (e) {
  $('[data-login]').hidden = false;
  $('[data-login-error]').textContent = e.message;
  throw e;
}
if (probniNacin) { $('[data-proba-note]').hidden = false; $('[data-proba]').hidden = false; }

const tabela = napraviTabelu({
  grid: $('[data-grid]'),
  wrap: $('[data-grid-wrap]'),
  pozadina: p,
  status,
  potvrdi,
  zbirEl: $('[data-zbirovi]'),
  naAnalizu: (filteri) => {
    pregled.postaviFiltere(filteri);
    otvoriTab('pregled');
  },
});
const pregled = napraviPregled($('[data-pregled]'), () => tabela.redovi());
const fakture = napraviFakture({ el: $('[data-panel="fakture"]'), pozadina: p, status, potvrdi });
const kalkulator = napraviKalkulator();

// Visina gornje trake (na mobitelu ima dva reda) za visinu tabele.
const traka = document.querySelector('.bar');
new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', `${traka.offsetHeight}px`)).observe(traka);

let ucitano = false;
p.pratiPrijavu(async (korisnik) => {
  $('[data-login]').hidden = !!korisnik;
  $('[data-app]').hidden = !korisnik;
  document.documentElement.classList.toggle('u-tabeli', !!korisnik && !$('[data-panel="troskovi"]').hidden);
  kalkulator.vidljiv(!!korisnik);
  if (!korisnik) { $('#email').focus(); return; }
  $('[data-who]').textContent = korisnik.email || '';
  if (ucitano) return;
  status('Učitavam…');
  try {
    tabela.postavi(await p.ucitajTroskove());
    ucitano = true;
    status('');
    podsjetnik();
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
$('[data-odjava]').addEventListener('click', async () => {
  tabela.potvrdiPolje();
  await fakture.napusti();
  await p.odjava();
  location.reload();
});

async function otvoriTab(ime) {
  tabela.potvrdiPolje();
  if (ime !== 'fakture') await fakture.napusti();
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === ime)));
  document.querySelectorAll('[data-panel]').forEach((x) => { x.hidden = x.dataset.panel !== ime; });
  // Na tabu Troškovi stranica se ne skrola (skrola se samo tabela).
  document.documentElement.classList.toggle('u-tabeli', ime === 'troskovi');
  if (ime === 'pregled') { pregled.crtaj(); window.scrollTo(0, 0); } else if (ime === 'fakture') { fakture.otvori(); window.scrollTo(0, 0); } else tabela.fokus();
}
document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => otvoriTab(t.dataset.tab)));

/* Podsjetnik za rezervnu kopiju (finansije i fakture): kad zadnja kopija (s bilo kojeg uređaja) ima 7 ili više dana. */
async function podsjetnik() {
  const el = $('[data-podsjetnik]');
  let m;
  try { m = await p.ucitajMeta(); } catch { return; }
  const n = m.zadnjaKopija ? danaOd(m.zadnjaKopija) : null;
  const bezFaktura = n !== null && m.faktura === undefined; // kopija napravljena prije nego što je obuhvatala fakture
  const treba = tabela.redovi().length > 0 && (n === null || n >= PODSJETI_DANA || bezFaktura);
  el.hidden = !treba;
  if (treba) {
    $('[data-podsjetnik-tekst]').textContent = n === null
      ? 'Rezervna kopija još nije preuzeta.'
      : bezFaktura ? 'U zadnjoj rezervnoj kopiji nema faktura. Preuzmite novu.' : `Zadnja rezervna kopija je od prije ${dana(n)}.`;
  }
}
$('[data-podsjetnik-preuzmi]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  tabela.potvrdiPolje();
  btn.disabled = true;
  const cilj = await folderZaKopiju();
  if (cilj.otkazano) { btn.disabled = false; status('Kopija nije spremljena: folder nije izabran', true); return; }
  status('Pravim kopiju…');
  try {
    const sve = await ucitajZaKopiju(p);
    const k = await spremiKopiju(sve, cilj.folder);
    await p.spremiMeta({ zadnjaKopija: k.sada.toISOString(), redova: sve.redovi.length, faktura: sve.fakture.length });
    status(porukaKopije(k));
    $('[data-podsjetnik]').hidden = true;
  } catch (err) {
    console.error(err);
    status('Kopija nije napravljena, provjerite internet', true);
  } finally {
    btn.disabled = false;
  }
});
