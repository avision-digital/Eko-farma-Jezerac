/* CRM: prijava, tabovi Finansije, Fakture, Pregled i Kopija, status spremanja. */
import { podaci, probniNacin } from './podaci.js';
import { napraviTabelu } from './tabela.js';
import { napraviPregled } from './pregled.js';
import { napraviFakture } from './fakture.js';
import { prijavaGreska } from './prijava.js';
import { napraviStatus, napraviPotvrdu } from './ui.js';
import { danaOd, dana, PODSJETI_DANA } from './kopija.js';
import { napraviKopiju } from './kopija-tab.js';
import { napraviKalkulator } from './kalkulator.js';
import { ukljuciPolja } from './polja.js';
import { napraviSesiju } from './sesija.js';

const $ = (s) => document.querySelector(s);
const status = napraviStatus($('[data-status]'));
const potvrdi = napraviPotvrdu();
ukljuciPolja();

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
  zaglavlje: $('[data-filter-akcije]'),
  pozadina: p,
  status,
  potvrdi,
  naAnalizu: (filteri) => {
    pregled.postaviFiltere(filteri);
    otvoriTab('pregled');
  },
});
const pregled = napraviPregled($('[data-pregled]'), () => tabela.redovi());
const fakture = napraviFakture({ el: $('[data-panel="fakture"]'), pozadina: p, status, potvrdi });
const kopija = napraviKopiju({ el: $('[data-panel="kopija"]'), pozadina: p, status, potvrdi, poslijeKopije: () => podsjetnik() });
const kalkulator = napraviKalkulator();
const sesija = napraviSesiju({ p, potvrdi, prije: async () => { tabela.potvrdiPolje(); await fakture.napusti(); } });

// Visina gornje trake (na mobitelu ima dva reda) za visinu tabele.
const traka = document.querySelector('.bar');
new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', `${traka.offsetHeight}px`)).observe(traka);

let ucitano = false;
p.pratiPrijavu(async (korisnik) => {
  if (!korisnik && ucitano) { location.reload(); return; } // odjava u drugom tabu: podaci ne smiju ostati ni na ovom ekranu
  if (!sesija.pocetak(korisnik)) { $('[data-login]').hidden = false; $('[data-login-error]').textContent = 'Prijava je istekla. Kad bude interneta, zadnje izmjene će se poslati, pa se prijavite ponovo.'; return; }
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
    if (kopija.poslijeVracanja) otvoriTab('kopija');
  } catch (e) {
    console.error(e);
    status('Učitavanje nije uspjelo', true);
  }
});

$('[data-login-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('[data-login-error]').textContent = '';
  try { await sesija.prijava($('#email').value.trim(), $('#lozinka').value, $('#ostani').checked); } catch (err) { $('[data-login-error]').textContent = prijavaGreska(err); }
});
$('[data-odjava]').addEventListener('click', () => sesija.odjavi());

async function otvoriTab(ime) {
  tabela.potvrdiPolje();
  if (ime !== 'fakture') await fakture.napusti();
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === ime)));
  document.querySelectorAll('[data-panel]').forEach((x) => { x.hidden = x.dataset.panel !== ime; });
  // Na tabu Finansije stranica se ne skrola (skrola se samo tabela).
  document.documentElement.classList.toggle('u-tabeli', ime === 'troskovi');
  if (ime === 'pregled') { pregled.crtaj(); window.scrollTo(0, 0); } else if (ime === 'fakture') { fakture.otvori(); window.scrollTo(0, 0); } else if (ime === 'kopija') { kopija.otvori(); window.scrollTo(0, 0); } else tabela.fokus();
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
$('[data-podsjetnik-preuzmi]').addEventListener('click', (e) => { tabela.potvrdiPolje(); kopija.preuzmi(e.currentTarget); });
