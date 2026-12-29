/*
 * Trajanje prijave i odjava, isto za admin i CRM.
 *
 * Bez kvačice "Ostani prijavljen na ovom uređaju" prijava važi dok je preglednik otvoren, a najviše 30 minuta bez rada.
 * S kvačicom važi dok se CRM ili admin ne otvori 14 dana. Rad u jednom tabu se računa i za ostale.
 *
 * Odjava briše i podatke koje je CRM ostavio u pregledniku (Firestoreova lokalna kopija finansija i faktura, filteri
 * Pregleda s imenima kupaca), da ih na tuđem ili izgubljenom računaru niko ne može pročitati.
 * Postavke kase i foldera ostaju: u njima nema podataka kupaca, a bez njih bi se kasa morala ponovo povezivati.
 */
const KLJUC = 'crm-aktivnost'; // { v: vrijeme zadnjeg rada, ostani: kvačica pri prijavi }
const LICNO = ['crm-analitika'];
const MINUTA = 60_000;
export const BEZ_RADA = 30 * MINUTA;
export const BEZ_OTVARANJA = 14 * 24 * 60 * MINUTA;

const citaj = () => { try { return JSON.parse(localStorage.getItem(KLJUC)); } catch { return null; } };
const pisi = (o) => { try { localStorage.setItem(KLJUC, JSON.stringify(o)); } catch { /* bez pamćenja */ } };

// Prijave od prije ove provjere nemaju zapis: važe kao "Ostani prijavljen".
export const istekla = (o, sada = Date.now()) => !!o && Number.isFinite(o.v) && sada - o.v > (o.ostani === false ? BEZ_RADA : BEZ_OTVARANJA);

/*
 * p: pozadina iz podaci.js; prije: šta uraditi prije odjave (spremiti otvoreno polje);
 * potvrdi: dijalog, za slučaj da izmjene još nisu poslane jer nema interneta.
 */
export function napraviSesiju({ p, prije = async () => {}, potvrdi }) {
  let prijavljen = false;
  let uToku = false;
  let zapisano = 0;

  const biljezi = () => {
    if (!prijavljen || Date.now() - zapisano < MINUTA / 2) return;
    // Ako je u međuvremenu isteklo (npr. računar je spavao), prvi klik ne smije produžiti prijavu.
    if (istekla(citaj())) { odjavi({ sama: true }); return; }
    zapisano = Date.now();
    pisi({ v: zapisano, ostani: citaj()?.ostani ?? true });
  };

  // sama: automatska odjava, ne pita ništa; ako izmjene još nisu poslane, čeka internet i proba ponovo.
  async function odjavi({ sama = false } = {}) {
    if (uToku) return;
    uToku = true;
    try {
      await prije();
      if (!(await p.sveJePoslano())) {
        if (sama) return;
        if (!(await potvrdi('Izmjene još nisu poslane', 'Nema interneta, pa zadnje izmjene još nisu sačuvane. Ako se sada odjavite, izgubiće se.', 'Odjavi se'))) return;
      }
      for (const k of LICNO) { try { localStorage.removeItem(k); } catch { /* ništa */ } }
      try { localStorage.removeItem(KLJUC); } catch { /* ništa */ }
      await p.odjava();
      location.reload(); // i podaci s ekrana
    } finally { uToku = false; }
  }

  for (const d of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(d, biljezi, { passive: true, capture: true });
  const provjeri = () => { if (prijavljen && istekla(citaj())) odjavi({ sama: true }); };
  setInterval(provjeri, MINUTA / 2);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) provjeri(); });

  return {
    odjavi,
    prijava: async (email, lozinka, ostani) => {
      const ponovo = prijavljen;
      pisi({ v: Date.now(), ostani: !!ostani });
      await p.prijava(email, lozinka, !!ostani);
      if (ponovo) location.reload(); // ponovna prijava istog naloga: Firebase to ne javi kao promjenu
    },
    // Poziva se kad Firebase javi da li je neko prijavljen. false = prijava je istekla, podatke ne treba učitavati.
    pocetak(korisnik) {
      prijavljen = !!korisnik;
      if (!prijavljen) return true;
      if (istekla(citaj())) { odjavi({ sama: true }); return false; }
      zapisano = 0;
      biljezi();
      return true;
    },
  };
}
