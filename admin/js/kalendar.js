/*
 * Kalendar za odabir datuma: strelice za mjesec, klik na naslov za izbor mjeseca i godine, dugme Danas.
 * Može označiti jedan datum ili raspon od-do. Klik u kalendaru ne uzima fokus polju u koje se piše.
 */
import { danasIso } from './format.js';

const MJESECI = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
const KRATKO = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const DANI = ['Po', 'Ut', 'Sr', 'Če', 'Pe', 'Su', 'Ne'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export class Kalendar {
  constructor({ onPick } = {}) {
    this.el = document.createElement('div');
    this.el.className = 'kal';
    this.onPick = onPick;
    this.od = null;
    this.do = null;
    const d = new Date();
    this.y = d.getFullYear();
    this.m = d.getMonth();
    this.pogled = 'dani';
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.nav) {
        const n = Number(b.dataset.nav);
        if (this.pogled === 'dani') {
          const d2 = new Date(this.y, this.m + n, 1);
          this.y = d2.getFullYear();
          this.m = d2.getMonth();
        } else this.y += n;
        this.crtaj();
      } else if ('naslov' in b.dataset) {
        this.pogled = this.pogled === 'dani' ? 'mjeseci' : 'dani';
        this.crtaj();
      } else if (b.dataset.mj) {
        this.m = Number(b.dataset.mj);
        this.pogled = 'dani';
        this.crtaj();
      } else if (b.dataset.dan) {
        this.onPick?.(b.dataset.dan);
      }
    });
  }

  // Označi datum (ili raspon) i pokaži njegov mjesec.
  postavi(od = null, doDatuma = null) {
    this.oznaci(od, doDatuma);
    const osnova = od || doDatuma;
    if (osnova) {
      this.y = Number(osnova.slice(0, 4));
      this.m = Number(osnova.slice(5, 7)) - 1;
    }
    this.pogled = 'dani';
    this.crtaj();
  }

  // Označi bez pomjeranja mjeseca (kod biranja raspona klikom).
  oznaci(od = null, doDatuma = null) {
    this.od = od || null;
    this.do = doDatuma || null;
    this.crtaj();
  }

  crtaj() {
    const glava = (naslov, opisNazad, opisNaprijed) => `
      <div class="kal-head">
        <button type="button" class="kal-nav" data-nav="-1" aria-label="${opisNazad}">‹</button>
        <button type="button" class="kal-naslov" data-naslov aria-label="Izbor mjeseca i godine">${naslov}</button>
        <button type="button" class="kal-nav" data-nav="1" aria-label="${opisNaprijed}">›</button>
      </div>`;
    if (this.pogled === 'mjeseci') {
      this.el.innerHTML = `${glava(this.y, 'Prethodna godina', 'Sljedeća godina')}
        <div class="kal-mjeseci">${KRATKO.map((k, i) => `<button type="button" data-mj="${i}" class="${i === this.m ? 'is-on' : ''}">${k}</button>`).join('')}</div>`;
      return;
    }
    const danas = danasIso();
    const pomak = (new Date(this.y, this.m, 1).getDay() + 6) % 7;
    let dani = '';
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(this.y, this.m, 1 - pomak + i);
      const v = iso(d);
      const k = [];
      if (d.getMonth() !== this.m) k.push('is-van');
      if (v === danas) k.push('is-danas');
      if (v === this.od || v === this.do) k.push('is-on');
      else if (this.od && this.do && v > this.od && v < this.do) k.push('is-u');
      dani += `<button type="button" data-dan="${v}" class="${k.join(' ')}" aria-label="${d.getDate()}. ${MJESECI[d.getMonth()]} ${d.getFullYear()}">${d.getDate()}</button>`;
    }
    this.el.innerHTML = `${glava(`${MJESECI[this.m]} ${this.y}`, 'Prethodni mjesec', 'Sljedeći mjesec')}
      <div class="kal-dani">${DANI.map((d) => `<span>${d}</span>`).join('')}${dani}</div>
      <div class="kal-dno"><button type="button" class="kal-danas" data-dan="${danas}">Danas</button></div>`;
  }
}

// Kalendar koji iskoči ispod polja za unos (u tabeli). Polje zadržava fokus, pa se datum može i upisati.
export class KalendarPolje {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'kal-pop';
    this.el.hidden = true;
    this.kal = new Kalendar({ onPick: (v) => this.onPick?.(v) });
    this.el.append(this.kal.el);
    document.body.append(this.el);
  }

  get otvoren() { return !this.el.hidden; }

  otvori(polje, datum, onPick) {
    if (this.polje && this.polje !== polje) this.polje.classList.remove('is-otvoren');
    this.polje = polje;
    polje.classList.add('is-otvoren');
    this.onPick = onPick;
    this.kal.postavi(datum);
    this.el.hidden = false;
    this.smjesti();
  }

  // Ispod polja, ili iznad ako ispod nema mjesta.
  smjesti() {
    const polje = this.polje;
    if (!polje?.isConnected) return;
    const r = polje.getBoundingClientRect();
    // Širok kao polje; u uskom polju (tabela, Od i Do) najmanje koliko treba za sedam dana.
    this.el.style.width = `${Math.max(248, r.width)}px`;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const lijevo = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const ispod = window.innerHeight - r.bottom;
    this.el.style.left = `${Math.round(lijevo)}px`;
    this.el.style.top = `${Math.round(ispod < h + 8 && r.top > h + 8 ? r.top - h - 4 : r.bottom + 4)}px`;
  }

  zatvori() {
    this.el.hidden = true;
    this.polje?.classList.remove('is-otvoren');
    this.polje = null;
    this.onPick = null;
  }
}
