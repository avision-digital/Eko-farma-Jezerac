/* CRM: prijava, tabovi Troškovi i Pregled, status spremanja. */
import { podaci, probniNacin } from './podaci.js';
import { napraviTabelu } from './tabela.js';
import { napraviPregled } from './pregled.js';
import { prijavaGreska } from './prijava.js';
import { napraviStatus, napraviPotvrdu } from './ui.js';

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
  brojac: (t) => { $('[data-count]').textContent = t; },
});
const pregled = napraviPregled($('[data-pregled]'), () => tabela.redovi());

let ucitano = false;
p.pratiPrijavu(async (korisnik) => {
  $('[data-login]').hidden = !!korisnik;
  $('[data-app]').hidden = !korisnik;
  if (!korisnik) { $('#email').focus(); return; }
  $('[data-who]').textContent = korisnik.email || '';
  if (ucitano) return;
  status('Učitavam…');
  try {
    tabela.postavi(await p.ucitajTroskove());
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
$('[data-odjava]').addEventListener('click', async () => {
  tabela.potvrdiPolje();
  await p.odjava();
  location.reload();
});

document.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => {
  tabela.potvrdiPolje();
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
  document.querySelectorAll('[data-panel]').forEach((x) => { x.hidden = x.dataset.panel !== t.dataset.tab; });
  if (t.dataset.tab === 'pregled') pregled.crtaj();
  else tabela.fokus();
}));
