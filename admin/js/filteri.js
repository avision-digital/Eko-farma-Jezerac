/*
 * Filteri troškova, isti u tabeli (padajući meni ispod naslova svake kolone) i u Pregledu (analitika po izboru).
 * Datum: raspon od-do u jednom filteru, s kalendarom i brzim izborom perioda.
 * Tekst: kvačice na vrijednostima ili pretraga dijela teksta (radi i * i ? kao u Accessu).
 * Brojevi: veće od 0, jednako 0, manje od 0 ili raspon od-do.
 */
import { kolona, vrijednost, otvoreno, vrstaOd, VRSTE, nazivJedinice } from './kolone.js';
import { Kalendar } from './kalendar.js';
import { prikaziDatum, unesiDatum, unesiBroj, broj, cijeli, escapeHtml, like } from './format.js';

const pad = (n) => String(n).padStart(2, '0');

export function vrstaFiltera(c) {
  if (c.tip === 'datum') return 'datum';
  if (c.tip === 'broj' || c.tip === 'racun') return 'broj';
  if (c.tip === 'vrsta') return 'vrsta';
  return 'tekst';
}

export function periodi() {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  const dan = (yy, mm, dd) => `${yy}-${pad(mm + 1)}-${pad(dd)}`;
  const kraj = (yy, mm) => dan(yy, mm, new Date(yy, mm + 1, 0).getDate());
  const pm = new Date(y, m - 1, 1);
  const danas = dan(y, m, d.getDate());
  return [
    { k: 'danas', naziv: 'Danas', od: danas, do: danas },
    { k: 'mjesec', naziv: 'Ovaj mjesec', od: dan(y, m, 1), do: kraj(y, m) },
    { k: 'prosli', naziv: 'Prošli mjesec', od: dan(pm.getFullYear(), pm.getMonth(), 1), do: kraj(pm.getFullYear(), pm.getMonth()) },
    { k: 'godina', naziv: 'Ova godina', od: `${y}-01-01`, do: `${y}-12-31` },
    { k: 'proslaGodina', naziv: 'Prošla godina', od: `${y - 1}-01-01`, do: `${y - 1}-12-31` },
    { k: 'sve', naziv: 'Sve', od: '', do: '' },
  ];
}

// "Nije plaćeno" veće od 0 traži stvarne dugove: isporuka plaćena unaprijed ili kasnijom uplatom nije dug.
export const samoDug = (f) => f?.k === 'nije' && f.uslov === 'vece';

export function prazanFilter(k) {
  const t = vrstaFiltera(kolona(k));
  if (t === 'datum') return { k, od: '', do: '' };
  if (t === 'broj') return { k, uslov: '', min: null, max: null };
  return { k, vrijednosti: [], trazi: '' };
}

// Period s imenom (npr. "Ova godina") se pri učitavanju preračuna, da sljedeće godine pokazuje novu godinu.
export function osvjeziPeriod(f) {
  if (!f.p) return f;
  const p = periodi().find((x) => x.k === f.p);
  return p ? { ...f, od: p.od, do: p.do } : f;
}

export function aktivan(f) {
  const t = vrstaFiltera(kolona(f.k));
  if (t === 'datum') return !!(f.od || f.do);
  if (t === 'broj') return !!f.uslov || f.min != null || f.max != null;
  return f.vrijednosti.length > 0 || !!f.trazi;
}

// Pretraga dijela teksta; sa * ? # radi kao "like" u Accessu.
export function pretraga(q) {
  const t = q.trim();
  if (/[*?#]/.test(t)) { const re = like(t); return (v) => re.test(v); }
  const mala = t.toLowerCase();
  return (v) => String(v).toLowerCase().includes(mala);
}

const centi = (n) => Math.round(n * 100);
const vrijednostZaFilter = (r, c, t) => (t === 'vrsta' ? (vrstaOd(r.pr) ?? '') : (r[c.k] ?? ''));

// Vraća funkciju koja kaže prolazi li red sve filtere.
export function provjera(filteri) {
  const testovi = filteri.filter(aktivan).map((f) => {
    const c = kolona(f.k);
    const t = vrstaFiltera(c);
    if (t === 'datum') return (r) => (!f.od || (r.datum && r.datum >= f.od)) && (!f.do || (r.datum && r.datum <= f.do));
    if (t === 'broj') {
      return (r) => {
        const v = samoDug(f) ? otvoreno(r) : vrijednost(r, c);
        const n = v == null ? 0 : centi(v);
        if (f.uslov === 'vece' && !(n > 0)) return false;
        if (f.uslov === 'nula' && n !== 0) return false;
        if (f.uslov === 'manje' && !(n < 0)) return false;
        if (f.min != null && (v == null || n < centi(f.min))) return false;
        if (f.max != null && (v == null || n > centi(f.max))) return false;
        return true;
      };
    }
    if (f.vrijednosti.length) { const skup = new Set(f.vrijednosti); return (r) => skup.has(vrijednostZaFilter(r, c, t)); }
    const nadji = pretraga(f.trazi);
    if (c.k === 'jm') return (r) => { const v = vrijednostZaFilter(r, c, t); return nadji(v) || nadji(nazivJedinice(v)); };
    return (r) => nadji(vrijednostZaFilter(r, c, t));
  });
  return (r) => testovi.every((test) => test(r));
}

// Naziv vrijednosti u meniju: Prihod/Rashod za vrstu, puna riječ za jedinicu mjere (kg → kilogram).
const nazivVrijednosti = (t, v, k) => {
  if (t === 'vrsta') return VRSTE[v] ?? '(prazno)';
  if (v === '') return '(prazno)';
  return k === 'jm' ? nazivJedinice(v) : v;
};

export function opisFiltera(f) {
  const t = vrstaFiltera(kolona(f.k));
  if (t === 'datum') {
    const p = periodi().find((x) => x.od === (f.od || '') && x.do === (f.do || ''));
    if (p) return p.naziv;
    if (f.od && f.do) return `${prikaziDatum(f.od)} – ${prikaziDatum(f.do)}`;
    return f.od ? `od ${prikaziDatum(f.od)}` : `do ${prikaziDatum(f.do)}`;
  }
  if (t === 'broj') {
    const d = [];
    if (f.uslov) d.push({ vece: '> 0', nula: '= 0', manje: '< 0' }[f.uslov]);
    if (f.min != null && f.max != null) d.push(`${broj(f.min)} – ${broj(f.max)}`);
    else if (f.min != null) d.push(`od ${broj(f.min)}`);
    else if (f.max != null) d.push(`do ${broj(f.max)}`);
    return d.join(', ') || 'Sve';
  }
  const nazivi = [...new Set(f.vrijednosti.map((v) => nazivVrijednosti(t, v, f.k)))];
  if (nazivi.length === 1) return nazivi[0];
  if (nazivi.length > 1) return t === 'vrsta' ? nazivi.join(', ') : `${nazivi.length} odabrano`;
  if (f.trazi) return `„${f.trazi}”`;
  return 'Sve';
}

/* ---------- Padajući meni filtera ---------- */

const MAX_STAVKI = 300;

export class FilterMeni {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'meni';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    document.body.append(this.el);
    this.kal = new Kalendar({ onPick: (v) => this.kliknutDan(v) });
    document.addEventListener('mousedown', (e) => {
      if (!this.otvoren || this.el.contains(e.target) || this.sidro?.contains(e.target)) return;
      this.zatvori();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!this.otvoren || e.key !== 'Escape') return;
      e.preventDefault();
      const s = this.sidro;
      this.zatvori();
      s?.focus();
    });
    // Na mobitelu tastatura mijenja samo visinu prozora: tada se meni samo pomjeri, ne zatvara.
    let sirina = window.innerWidth;
    window.addEventListener('resize', () => {
      if (window.innerWidth !== sirina) { sirina = window.innerWidth; this.zatvori(); return; }
      if (this.otvoren) this.smjesti();
    });
  }

  get otvoren() { return !this.el.hidden; }

  zatvori() {
    if (!this.otvoren) return;
    clearTimeout(this.tajmer);
    if (this.cekaPromjena) this.javi();
    this.el.hidden = true;
    const kraj = this.onClose;
    this.onClose = null;
    this.onChange = null;
    this.sidro = null;
    kraj?.();
  }

  pokazi(sidro, klasa, naziv) {
    this.el.className = `meni ${klasa}`;
    this.el.setAttribute('aria-label', naziv);
    this.el.hidden = false;
    this.smjesti();
  }

  smjesti() {
    const sidro = this.sidro;
    if (!sidro?.isConnected) return;
    const r = sidro.getBoundingClientRect();
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const lijevo = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    let gore = r.bottom + 4;
    if (gore + h > window.innerHeight - 8) gore = r.top - h - 4 > 8 ? r.top - h - 4 : Math.max(8, window.innerHeight - h - 8);
    this.el.style.left = `${Math.round(lijevo)}px`;
    this.el.style.top = `${Math.round(gore)}px`;
  }

  // Lista za izbor (npr. "Dodaj filter": koja kolona).
  izbor({ sidro, naziv, stavke, onPick }) {
    this.zatvori();
    this.sidro = sidro;
    this.el.innerHTML = `<ul class="meni-izbor">${stavke.map((s, i) => `<li><button type="button" data-i="${i}">${escapeHtml(s.naziv)}</button></li>`).join('')}</ul>`;
    this.el.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
      const s = stavke[Number(b.dataset.i)];
      this.zatvori();
      onPick(s);
    }));
    this.pokazi(sidro, 'meni-uski', naziv);
    this.el.querySelector('button')?.focus();
  }

  // filter: trenutni filter kolone; redovi: redovi koji prolaze ostale filtere (za listu vrijednosti i brojeve).
  otvori({ sidro, filter, redovi, onChange, onClose }) {
    this.zatvori();
    this.sidro = sidro;
    this.f = structuredClone(filter);
    this.redovi = redovi;
    this.onChange = onChange;
    this.onClose = onClose;
    this.c = kolona(filter.k);
    this.t = vrstaFiltera(this.c);
    if (this.t === 'datum') this.crtajDatum();
    else if (this.t === 'broj') this.crtajBroj();
    else this.crtajListu();
    this.pokazi(sidro, `meni-${this.t}`, `Filter: ${this.c.naslov}`);
    // Na ekranu na dodir pretraga se ne fokusira sama, da tastatura ne prekrije listu.
    if (!window.matchMedia('(pointer: coarse)').matches) this.el.querySelector('[data-trazi]')?.focus();
  }

  javi() {
    this.cekaPromjena = false;
    this.onChange?.(structuredClone(this.f));
  }

  kasnije(ms = 250) {
    clearTimeout(this.tajmer);
    this.cekaPromjena = true;
    this.tajmer = setTimeout(() => this.javi(), ms);
  }

  dno() {
    return '<div class="meni-dno"><button type="button" class="meni-link" data-ponisti>Poništi filter</button></div>';
  }

  vezi(sel, dog, fn) {
    this.el.querySelectorAll(sel).forEach((x) => x.addEventListener(dog, fn));
  }

  /* ----- Tekst i vrsta: kvačice i pretraga ----- */

  crtajListu() {
    const n = new Map();
    for (const r of this.redovi) { const v = vrijednostZaFilter(r, this.c, this.t); n.set(v, (n.get(v) || 0) + 1); }
    for (const v of this.f.vrijednosti) if (!n.has(v)) n.set(v, 0);
    let vrijednosti = [...n.keys()];
    if (this.t === 'vrsta') vrijednosti = ['p', 'r', ''].filter((v) => n.has(v));
    // Vrijednosti s istim nazivom su jedna stavka (npr. "ško" i " ško" su obje "školjka").
    const grupe = new Map();
    for (const v of vrijednosti) {
      const naziv = nazivVrijednosti(this.t, v, this.c.k);
      const g = grupe.get(naziv) || { naziv, vs: [], n: 0, prazno: v === '' };
      g.vs.push(v);
      g.n += n.get(v);
      grupe.set(naziv, g);
    }
    // "(prazno)" se ne nudi u meniju (osim ako je od ranije uključeno, da se može isključiti).
    this.stavke = [...grupe.values()].filter((g) => !g.prazno || g.vs.some((v) => this.f.vrijednosti.includes(v)));
    if (this.t !== 'vrsta') this.stavke.sort((a, b) => a.prazno - b.prazno || a.naziv.localeCompare(b.naziv, 'bs'));
    this.el.innerHTML = `${this.t === 'tekst' ? `<div class="meni-trazi"><input type="search" data-trazi placeholder="Traži…" aria-label="Traži u koloni ${escapeHtml(this.c.naslov)}" autocomplete="off" spellcheck="false" value="${escapeHtml(this.f.trazi)}"></div>` : ''}
      <ul class="meni-lista" data-lista></ul>${this.dno()}`;
    this.crtajStavke();
    const trazi = this.el.querySelector('[data-trazi]');
    trazi?.addEventListener('input', () => { this.f.trazi = trazi.value.trim(); this.crtajStavke(); this.kasnije(); });
    trazi?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.zatvori(); } });
    this.el.querySelector('[data-lista]').addEventListener('change', (e) => {
      const cb = e.target;
      if ('sve' in cb.dataset) this.f.vrijednosti = [];
      else {
        const { vs } = this.vidljive[Number(cb.dataset.v)];
        const bez = this.f.vrijednosti.filter((x) => !vs.includes(x));
        this.f.vrijednosti = cb.checked ? [...bez, ...vs] : bez;
      }
      const sve = this.el.querySelector('[data-sve]');
      sve.checked = !this.f.vrijednosti.length;
      if (sve.checked) this.el.querySelectorAll('[data-v]').forEach((x) => { x.checked = false; });
      this.javi();
    });
    this.vezi('[data-ponisti]', 'click', () => { this.f = { ...this.f, vrijednosti: [], trazi: '' }; if (trazi) trazi.value = ''; this.crtajStavke(); this.javi(); });
  }

  crtajStavke() {
    const odabrane = new Set(this.f.vrijednosti);
    const nadji = this.f.trazi ? pretraga(this.f.trazi) : null;
    const ukljucena = (s) => s.vs.some((v) => odabrane.has(v));
    const prve = this.stavke.filter(ukljucena);
    const ostale = this.stavke.filter((s) => !ukljucena(s) && (!nadji || nadji(s.naziv) || s.vs.some((v) => nadji(v))));
    this.vidljive = [...prve, ...ostale];
    const prikaz = this.vidljive.slice(0, MAX_STAVKI);
    const visak = this.vidljive.length - prikaz.length;
    this.el.querySelector('[data-lista]').innerHTML = `
      <li><label><input type="checkbox" data-sve ${odabrane.size ? '' : 'checked'}><span>Sve</span></label></li>
      ${prikaz.map((s, i) => `<li><label><input type="checkbox" data-v="${i}" ${ukljucena(s) ? 'checked' : ''}><span>${escapeHtml(s.naziv)}</span><small>${cijeli(s.n)}</small></label></li>`).join('')}
      ${visak > 0 ? `<li class="meni-napomena">Još ${cijeli(visak)}, upišite dio naziva.</li>` : ''}
      ${!this.vidljive.length ? '<li class="meni-napomena">Nema takvih vrijednosti.</li>' : ''}`;
  }

  /* ----- Datum: brzi izbor, od-do i kalendar u jednom ----- */

  crtajDatum() {
    this.biram = 'od';
    this.el.innerHTML = `
      <div class="meni-periodi">${periodi().map((p) => `<button type="button" data-p="${p.k}">${p.naziv}</button>`).join('')}</div>
      <div class="meni-od-do">
        <label><span>Od</span><input data-od placeholder="dd.mm.gg" autocomplete="off" aria-label="Datum od"></label>
        <label><span>Do</span><input data-do placeholder="dd.mm.gg" autocomplete="off" aria-label="Datum do"></label>
      </div>
      <p class="meni-uputa">U kalendaru kliknite prvi pa zadnji dan.</p>
      <div data-kal></div>${this.dno()}`;
    this.el.querySelector('[data-kal]').append(this.kal.el);
    this.kal.postavi(this.f.od, this.f.do);
    this.osvjeziDatum();
    this.vezi('[data-p]', 'click', (e) => {
      const p = periodi().find((x) => x.k === e.currentTarget.dataset.p);
      this.f = { k: this.f.k, od: p.od, do: p.do, p: p.k };
      this.javi();
      this.zatvori();
    });
    for (const strana of ['od', 'do']) {
      const polje = this.el.querySelector(`[data-${strana}]`);
      const primijeni = () => {
        const p = unesiDatum(polje.value);
        polje.classList.toggle('is-error', !!p.greska);
        if (p.greska) return;
        this.f[strana] = p.vrijednost || '';
        delete this.f.p;
        if (this.f.od && this.f.do && this.f.od > this.f.do) [this.f.od, this.f.do] = [this.f.do, this.f.od];
        this.biram = strana === 'od' ? 'do' : 'od';
        this.kal.postavi(this.f.od, this.f.do);
        this.osvjeziDatum();
        this.javi();
      };
      polje.addEventListener('change', primijeni);
      polje.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); primijeni(); } });
    }
    this.vezi('[data-ponisti]', 'click', () => {
      this.f = { k: this.f.k, od: '', do: '' };
      this.biram = 'od';
      this.kal.oznaci();
      this.osvjeziDatum();
      this.javi();
    });
  }

  kliknutDan(v) {
    if (this.t !== 'datum') return;
    delete this.f.p;
    if (this.biram === 'od') {
      this.f.od = v;
      this.f.do = '';
      this.biram = 'do';
    } else {
      if (this.f.od && v < this.f.od) { this.f.do = this.f.od; this.f.od = v; } else this.f.do = v;
      this.biram = 'od';
    }
    this.kal.oznaci(this.f.od, this.f.do);
    this.osvjeziDatum();
    this.javi();
  }

  osvjeziDatum() {
    const od = this.el.querySelector('[data-od]');
    const doPolje = this.el.querySelector('[data-do]');
    od.value = this.f.od ? prikaziDatum(this.f.od) : '';
    doPolje.value = this.f.do ? prikaziDatum(this.f.do) : '';
    od.classList.remove('is-error');
    doPolje.classList.remove('is-error');
    this.el.querySelectorAll('[data-p]').forEach((b) => {
      const p = periodi().find((x) => x.k === b.dataset.p);
      b.classList.toggle('is-on', p.od === (this.f.od || '') && p.do === (this.f.do || ''));
    });
  }

  /* ----- Brojevi ----- */

  crtajBroj() {
    const uslovi = [['', 'Sve'], ['vece', 'Veće od 0'], ['nula', 'Jednako 0'], ['manje', 'Manje od 0']];
    this.el.innerHTML = `
      <div class="meni-uslovi">${uslovi.map(([k, n]) => `<button type="button" data-u="${k}">${n}</button>`).join('')}</div>
      <div class="meni-od-do">
        <label><span>Od</span><input data-min inputmode="decimal" autocomplete="off" aria-label="Najmanje"></label>
        <label><span>Do</span><input data-max inputmode="decimal" autocomplete="off" aria-label="Najviše"></label>
      </div>${this.dno()}`;
    const osvjezi = () => {
      this.el.querySelectorAll('[data-u]').forEach((b) => b.classList.toggle('is-on', b.dataset.u === (this.f.uslov || '') && (b.dataset.u || (this.f.min == null && this.f.max == null))));
      this.el.querySelector('[data-min]').value = broj(this.f.min);
      this.el.querySelector('[data-max]').value = broj(this.f.max);
    };
    osvjezi();
    this.vezi('[data-u]', 'click', (e) => {
      const u = e.currentTarget.dataset.u;
      this.f = u ? { ...this.f, uslov: u } : { k: this.f.k, uslov: '', min: null, max: null };
      osvjezi();
      this.javi();
    });
    for (const strana of ['min', 'max']) {
      const polje = this.el.querySelector(`[data-${strana}]`);
      const primijeni = (odmah) => {
        const p = unesiBroj(polje.value);
        polje.classList.toggle('is-error', !!p.greska);
        if (p.greska) return;
        this.f[strana] = p.vrijednost;
        this.el.querySelectorAll('[data-u]').forEach((b) => b.classList.toggle('is-on', b.dataset.u === (this.f.uslov || '') && (b.dataset.u || (this.f.min == null && this.f.max == null))));
        if (odmah) this.javi(); else this.kasnije(400);
      };
      polje.addEventListener('input', () => primijeni(false));
      polje.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); primijeni(true); this.zatvori(); } });
    }
    this.vezi('[data-ponisti]', 'click', () => { this.f = { k: this.f.k, uslov: '', min: null, max: null }; osvjezi(); this.javi(); });
  }
}

