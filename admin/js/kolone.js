/*
 * Kolone tabele troškova, istim redom kao forma "troskovi" u Accessu, s istim formatima.
 * Koriste ih tabela, filteri, Pregled i izvoz za Excel.
 */
import { prikaziDatum, fiksno, broj } from './format.js';

const mul = (a, b) => (a == null || b == null ? null : a * b);
const sub = (a, b) => (a == null || b == null ? null : a - b);

// Polje "pr" iz Accessa: pb i pbd su prihod, rb i rbd rashod. U CRM-u se zove "Vrsta".
export const vrstaOd = (pr) => {
  const t = String(pr ?? '').trim().toLowerCase();
  if (t.startsWith('p')) return 'p';
  if (t.startsWith('r')) return 'r';
  return null;
};
export const VRSTE = { p: 'Prihod', r: 'Rashod' };
export const vrstaNaziv = (pr) => VRSTE[vrstaOd(pr)] ?? String(pr ?? '');
// Nova vrijednost kad se vrsta promijeni u CRM-u: najčešće oznake iz Accessa.
export const VRSTA_OZNAKA = { p: 'pb', r: 'rb' };

// Pune riječi za skraćenice jedinica mjere, za menije. U podacima ostaju skraćenice kao u Accessu.
export const JEDINICE = { ško: 'školjka', rn: 'račun', pak: 'paket', kom: 'komad', kg: 'kilogram', m: 'metar' };
export const nazivJedinice = (v) => JEDINICE[String(v ?? '').trim().toLowerCase()] ?? v;

// Redovi čiji dug podmiruje uplata iz drugog reda, i te uplate (puni ga podmirenje.js): red -> { nije, cijelo, uplata… }.
export const podmireno = new WeakMap();

export const KOLONE = [
  // w = udio u širini ekrana, min = najmanja širina u px (da stane naslov u jednom redu i sadržaj),
  // mob = najmanja širina na mobitelu (tamo se tabela skrola u stranu, pa tekst može biti širi),
  // sire = koliko se px doda najmanjoj širini na ekranima od 1340px.
  // Zadnje tri kolone su šire nego što brojevi u redovima traže, da kartice sa zbirovima ispod njih ne budu tijesne.
  { k: 'datum', naslov: 'Datum', w: 82, min: 70, mob: 72, tip: 'datum' },
  { k: 'bdk', naslov: 'Broj r/n', w: 120, min: 66, sire: 10, tip: 'tekst', max: 50 },
  { k: 'opis', naslov: 'Opis', w: 184, min: 71, mob: 96, tip: 'combo', max: 200 },
  { k: 'pr', naslov: 'Vrsta', w: 72, min: 69, tip: 'vrsta', prikaz: vrstaNaziv },
  { k: 'kol', naslov: 'Količina', w: 66, min: 68, tip: 'broj', prikaz: broj },
  { k: 'jm', naslov: 'Jedinica mjere', w: 84, min: 108, tip: 'tekst', max: 50 },
  { k: 'cjn', naslov: 'Cijena', w: 70, min: 60, tip: 'broj', prikaz: fiksno },
  { k: 'iznos', naslov: 'Iznos', w: 84, min: 74, tip: 'racun', racun: (r) => mul(r.cjn, r.kol), prikaz: fiksno, zbir: true },
  { k: 'isplata', naslov: 'Plaćeno', w: 84, min: 74, tip: 'broj', prikaz: fiksno, zbir: true },
  { k: 'nije', naslov: 'Nije plaćeno', w: 92, min: 92, tip: 'racun', racun: (r) => sub(mul(r.cjn, r.kol), r.isplata), prikaz: fiksno, zbir: true },
  { k: 'tdk', naslov: 'Konto', w: 124, min: 74, mob: 84, sire: 7, tip: 'combo', max: 50 },
  { k: 'dob', naslov: 'Dobavljač', w: 170, min: 84, mob: 96, tip: 'combo', max: 50 },
  { k: 'nisp', naslov: 'Način isplate', w: 100, min: 94, mob: 96, tip: 'combo', max: 50 },
  { k: 'iz1', naslov: 'Iz prihoda', w: 96, min: 74, mob: 96, tip: 'broj', prikaz: fiksno, zbir: true },
  { k: 'iz2', naslov: 'Hujdur', w: 104, min: 80, mob: 100, sire: 7, tip: 'broj', prikaz: fiksno, zbir: true },
  { k: 'iz3', naslov: 'Fulurija', w: 108, min: 82, mob: 104, sire: 7, tip: 'broj', prikaz: fiksno, zbir: true },
];

export const kolona = (k) => KOLONE.find((c) => c.k === k);
// Koliko je od stavke stvarno ostalo za platiti, kad se odbiju uplate iz drugih redova. Kolona "Nije plaćeno" je kao u
// Accessu (iznos minus plaćeno u tom redu), a ovo koriste filter "Veće od 0" i dugovanja u Pregledu.
export const otvoreno = (r) => podmireno.get(r)?.nije ?? kolona('nije').racun(r);
export const vrijednost = (r, c) => (c.racun ? c.racun(r) : r[c.k]);
export function tekstCelije(r, c) {
  const v = vrijednost(r, c);
  if (c.tip === 'datum') return prikaziDatum(v);
  if (c.prikaz) return c.prikaz(v);
  return v ?? '';
}
