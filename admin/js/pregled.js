/*
 * Pregled: statistika i analitika po izboru. Period se bira dugmadima (Danas, Ovaj mjesec, … Sve) ili upisom
 * od-do s kalendarom; uz to bilo koliko filtera po kolonama troškova (isti padajući meni kao u tabeli).
 * Sve brojke, graf i tabele računaju se samo za stavke koje prođu period i filtere.
 * Izvještaj po kontima je kao "troskovi1" u Accessu, a "Nije plaćeno" je stvarni dug (podmirenje.js). Prihod je vrsta pb/pbd, rashod rb/rbd.
 */
import { KOLONE, kolona, otvoreno, vrstaOd } from './kolone.js';
import { kljucPartnera } from './podmirenje.js';
import { FilterMeni, prazanFilter, provjera, aktivan, opisFiltera, osvjeziPeriod, periodi } from './filteri.js';
import { km, kratko, broj, cijeli, escapeHtml, prikaziDatum, unesiDatum } from './format.js';
import { KalendarPolje } from './kalendar.js';
import { strelicaPolja, fokusBezListe } from './polja.js';
import { pratiSkrol } from './ui.js';

const MJESECI = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const KLJUC = 'crm-analitika';
const iznos = (r) => (r.cjn ?? 0) * (r.kol ?? 0);
const vrsta = (r) => vrstaOd(r.pr);

function zbir(redovi) {
  const z = { iznos: 0, placeno: 0, iz1: 0, iz2: 0, iz3: 0, nije: 0, dug: 0, visak: 0, kol: 0, n: 0 };
  for (const r of redovi) {
    const i = iznos(r);
    z.iznos += i; z.placeno += r.isplata ?? 0; z.iz1 += r.iz1 ?? 0; z.iz2 += r.iz2 ?? 0; z.iz3 += r.iz3 ?? 0;
    // Stvarni dug: bez stavki koje je platila uplata iz drugog reda (npr. predračun plaćen unaprijed).
    const ostalo = otvoreno(r) ?? 0;
    z.nije += ostalo;
    z.dug += Math.max(0, ostalo); z.visak += Math.max(0, -ostalo); z.kol += r.kol ?? 0; z.n += 1;
  }
  return z;
}

function grupisi(redovi, kljuc) {
  const mapa = new Map();
  for (const r of redovi) {
    const k = kljuc(r) ?? '';
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(r);
  }
  return [...mapa.entries()].map(([k, rr]) => ({ k, redovi: rr, ...zbir(rr) }));
}

function grafMjeseci(redovi) {
  const mapa = new Map();
  for (const r of redovi) {
    if (!r.datum) continue;
    const k = r.datum.slice(0, 7);
    if (!mapa.has(k)) mapa.set(k, { p: 0, r: 0 });
    const v = vrsta(r);
    if (v) mapa.get(k)[v] += iznos(r);
  }
  const mj = [...mapa.keys()].sort().slice(-24);
  if (!mj.length) return '<p class="sub">Nema podataka za ovaj period.</p>';
  const max = Math.max(1, ...mj.map((k) => Math.max(mapa.get(k).p, mapa.get(k).r)));
  const W = 960; const H = 260; const L = 56; const B = 28; const T = 10;
  const sirina = (W - L - 10) / mj.length;
  const bar = Math.min(18, sirina / 2.6);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const korak = Math.pow(10, Math.floor(Math.log10(max)));
  const linije = [];
  for (let v = 0; v <= max; v += (max / korak > 5 ? korak * 2 : korak)) linije.push(v);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Prihodi i rashodi po mjesecima">`;
  for (const v of linije) svg += `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#efe6d4"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${kratko(v)}</text>`;
  mj.forEach((k, i) => {
    const x = L + i * sirina + sirina / 2;
    const { p, r } = mapa.get(k);
    svg += `<rect x="${x - bar - 1}" y="${y(p)}" width="${bar}" height="${y(0) - y(p)}" rx="3" fill="#2f7d3f"><title>${k}: prihodi ${km(p)} KM</title></rect>`;
    svg += `<rect x="${x + 1}" y="${y(r)}" width="${bar}" height="${y(0) - y(r)}" rx="3" fill="#e8862b"><title>${k}: rashodi ${km(r)} KM</title></rect>`;
    const [yy, mm] = k.split('-');
    svg += `<text x="${x}" y="${H - 10}" text-anchor="middle">${MJESECI[Number(mm) - 1]}${mm === '01' || i === 0 ? ` ${yy.slice(2)}` : ''}</text>`;
  });
  svg += '</svg><p class="legend"><span><i style="background:#2f7d3f"></i>Prihodi</span><span><i style="background:#e8862b"></i>Rashodi</span></p>';
  return svg;
}

const red = (cells, klasa = '') => `<tr class="${klasa}">${cells.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`;

function tabelaKonta(redovi) {
  const glava = '<thead><tr><th>Konto</th><th class="num">Iznos</th><th class="num">Plaćeno</th><th class="num">Iz prihoda</th><th class="num">Hujdur</th><th class="num">Fulurija</th><th class="num">Nije plaćeno</th></tr></thead>';
  let tijelo = '';
  for (const [v, naziv] of [['p', 'Prihodi'], ['r', 'Rashodi'], [null, 'Bez vrste']]) {
    const grupa = redovi.filter((r) => vrsta(r) === v);
    if (!grupa.length) continue;
    tijelo += `<tr class="group"><td colspan="7">${naziv}</td></tr>`;
    for (const g of grupisi(grupa, (r) => r.tdk).sort((a, b) => b.iznos - a.iznos)) {
      tijelo += red([escapeHtml(g.k || '(bez konta)'), km(g.iznos), km(g.placeno), km(g.iz1), km(g.iz2), km(g.iz3), km(g.nije)]);
    }
  }
  const z = zbir(redovi);
  const podnozje = `<tfoot>${red(['Ukupno:', km(z.iznos), km(z.placeno), km(z.iz1), km(z.iz2), km(z.iz3), km(z.nije)])}</tfoot>`;
  return `<table class="table">${glava}<tbody>${tijelo}</tbody>${podnozje}</table>`;
}

function tabelaTop(redovi, naslov) {
  const g = grupisi(redovi.filter((r) => r.dob), (r) => r.dob).sort((a, b) => b.iznos - a.iznos).slice(0, 10);
  if (!g.length) return '<p class="sub">Nema podataka.</p>';
  return `<table class="table"><thead><tr><th>${naslov}</th><th class="num">Stavki</th><th class="num">Iznos</th><th class="num">Nije plaćeno</th></tr></thead><tbody>${g.map((x) => red([escapeHtml(x.k), cijeli(x.n), km(x.iznos), km(x.nije)])).join('')}</tbody></table>`;
}

// Ko koliko duguje (kupci) ili kome dugujemo (dobavljači), i koliko je od uplate unaprijed još ostalo.
const DUGOVANJA = {
  p: { naslov: 'Dugovanja kupaca', opis: 'Uplate unaprijed su odbijene od isporuka istog kupca, od najstarije. „Unaprijed” je ono što je od uplate još ostalo.', ko: 'Kupac', dug: 'Duguje', prazno: '(bez kupca)', nema: 'Niko ne duguje.' },
  r: { naslov: 'Dugovanja prema dobavljačima', opis: 'Uplate su odbijene od računa istog dobavljača, od najstarijeg. „Unaprijed” je ono što je plaćeno više od računa.', ko: 'Dobavljač', dug: 'Dugujemo', prazno: '(bez dobavljača)', nema: 'Sve je plaćeno.' },
};
function panelDugovanja(svi, v) {
  const redovi = svi.filter((r) => vrsta(r) === v);
  if (!redovi.length) return '';
  const t = DUGOVANJA[v];
  const otvorenih = (x) => x.redovi.filter((r) => otvoreno(r) >= 0.005).length;
  const iznosIli = (n) => (n >= 0.005 ? km(n) : '');
  const suma = (l, f) => l.reduce((a, x) => a + f(x), 0);
  const g = grupisi(redovi, (r) => kljucPartnera(r.dob)).filter((x) => x.dug >= 0.005 || x.visak >= 0.005).sort((a, b) => b.dug - a.dug || b.visak - a.visak);
  const tabela = g.length ? `<table class="table"><thead><tr><th>${t.ko}</th><th class="num">Stavki</th><th class="num">${t.dug}</th><th class="num">Unaprijed</th></tr></thead><tbody>${g.map((x) => red([escapeHtml((x.redovi[0].dob || '').trim() || t.prazno), otvorenih(x) || '', iznosIli(x.dug), iznosIli(x.visak)])).join('')}</tbody><tfoot>${red(['Ukupno:', cijeli(suma(g, otvorenih)), km(suma(g, (x) => x.dug)), km(suma(g, (x) => x.visak))])}</tfoot></table>` : `<p class="sub">${t.nema}</p>`;
  return `<section class="panel panel-wide"><h2>${t.naslov}</h2><p class="sub">${t.opis}</p>${tabela}</section>`;
}

// Količina s jedinicom mjere; ako su jedinice različite, svaka posebno.
const hiljade = (n) => { const [c, d] = broj(Math.round(n * 100) / 100).split(','); return c.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? `,${d}` : ''); };

function kolicine(redovi) {
  const po = new Map();
  for (const r of redovi) {
    if (!r.kol) continue;
    const jm = (r.jm || '').trim();
    po.set(jm, (po.get(jm) || 0) + r.kol);
  }
  return [...po.entries()].sort((a, b) => b[1] - a[1]).map(([jm, n]) => `${hiljade(n)}${jm ? ` ${escapeHtml(jm)}` : ''}`);
}

function kolicina(redovi) {
  return kolicine(redovi).join(', ');
}

function tabelaOpis(redovi) {
  const g = grupisi(redovi, (r) => r.opis).sort((a, b) => b.iznos - a.iznos);
  if (!g.length) return '<p class="sub">Nema podataka.</p>';
  const prikaz = g.slice(0, 15);
  return `<table class="table"><thead><tr><th>Opis</th><th class="num">Stavki</th><th class="num">Količina</th><th class="num">Iznos</th></tr></thead><tbody>${prikaz.map((x) => red([escapeHtml(x.k || '(bez opisa)'), cijeli(x.n), kolicina(x.redovi), km(x.iznos)])).join('')}</tbody></table>${g.length > prikaz.length ? `<p class="sub" style="margin-top:8px">Prikazano 15 najvećih od ${cijeli(g.length)} opisa.</p>` : ''}`;
}

function ucitaj() {
  try {
    const f = JSON.parse(localStorage.getItem(KLJUC));
    if (Array.isArray(f) && f[0]?.k === 'datum' && f.every((x) => kolona(x?.k))) return f.map(osvjeziPeriod);
  } catch { /* nema spremljenih filtera */ }
  return null;
}

export function napraviPregled(el, dohvatiRedove) {
  const meni = new FilterMeni();
  const kalendar = new KalendarPolje();
  let skrolSjene = null;
  let sirina = window.innerWidth;
  window.addEventListener('scroll', () => { if (kalendar.otvoren) kalendar.smjesti(); }, { passive: true });
  window.addEventListener('resize', () => {
    if (window.innerWidth !== sirina) { sirina = window.innerWidth; kalendar.zatvori(); } else if (kalendar.otvoren) kalendar.smjesti();
  });
  const godina = periodi().find((p) => p.k === 'godina');
  // U Pregledu je "Sve" prvo dugme.
  const PERIODI_REDOM = () => { const sve = periodi(); return [...sve.filter((p) => p.k === 'sve'), ...sve.filter((p) => p.k !== 'sve')]; };
  // Prvi filter je uvijek period (datum, dugmad iznad); ostali se dodaju po želji.
  let filteri = ucitaj() || [{ k: 'datum', od: godina.od, do: godina.do, p: 'godina' }];

  const sacuvaj = () => { try { localStorage.setItem(KLJUC, JSON.stringify(filteri)); } catch { /* bez spremanja */ } };

  function crtaj() {
    el.innerHTML = `
      <div class="pregled-head">
        <div class="pregled-naslov"><h1>Pregled</h1><p class="sub" data-sazetak></p></div>
        <div class="period-od-do">
          <label>Od <input data-p="od" placeholder="dd.mm.gg" autocomplete="off" aria-label="Period od"></label>
          <label>Do <input data-p="do" placeholder="dd.mm.gg" autocomplete="off" aria-label="Period do"></label>
          <button class="btn btn-ghost print-btn" type="button" data-print>Ispiši</button>
        </div>
      </div>
      <div class="skrol-okvir chips-okvir">
        <div class="chips" role="group" aria-label="Period">
          ${PERIODI_REDOM().map((x) => `<button class="chip" type="button" data-period="${x.k}" aria-pressed="false">${x.naziv}</button>`).join('')}
          <span class="chips-crta" aria-hidden="true"></span>
          <button type="button" class="af-dodaj" data-af-dodaj aria-haspopup="dialog"><span class="plus" aria-hidden="true"></span>Dodaj filter</button>
        </div>
      </div>
      <div class="af" role="group" aria-label="Filteri za analitiku" data-af hidden></div>
      <div data-rez></div>`;
    el.querySelector('[data-print]').addEventListener('click', () => window.print());
    const dodaj = el.querySelector('[data-af-dodaj]');
    dodaj.addEventListener('click', () => {
      if (meni.otvoren && meni.sidro === dodaj) { meni.zatvori(); return; }
      meni.izbor({
        sidro: dodaj,
        naziv: 'Kolona za filter',
        stavke: KOLONE.filter((c) => c.k !== 'datum').map((c) => ({ k: c.k, naziv: c.naslov })),
        onPick: (s) => {
          filteri.push(prazanFilter(s.k));
          crtajFiltere();
          const i = filteri.length - 1;
          otvoriFilter(i, el.querySelector(`[data-af-i="${i}"]`));
        },
      });
    });
    el.querySelectorAll('[data-period]').forEach((b) => b.addEventListener('click', () => {
      const x = periodi().find((p) => p.k === b.dataset.period);
      filteri[0] = { k: 'datum', od: x.od, do: x.do, p: x.k };
      kalendar.zatvori();
      osvjeziPeriod();
      promjena(false);
    }));
    el.querySelectorAll('[data-p]').forEach(vezatiDatum);
    osvjeziPeriod();
    // Red dugmadi: sjena gdje ima još dugmadi.
    const traka = el.querySelector('.chips');
    skrolSjene?.stop();
    skrolSjene = pratiSkrol(traka.parentElement, traka);
    crtajFiltere();
    crtajRezultate();
  }

  const periodFiltera = (f) => periodi().find((p) => (f.p ? p.k === f.p : p.od === (f.od || '') && p.do === (f.do || '')));

  // Od i Do kako se prikazuju: kod "Sve" od prvog upisa u tabeli (nastanak farme) do danas.
  function prikazPerioda() {
    const f = filteri[0];
    if (periodFiltera(f)?.k !== 'sve') return { od: f.od || '', do: f.do || '' };
    let prvi = '';
    for (const r of dohvatiRedove()) {
      const d = (r.datum || '').slice(0, 10);
      if (d && (!prvi || d < prvi)) prvi = d;
    }
    return { od: f.od || prvi, do: f.do || periodi().find((p) => p.k === 'danas').od };
  }

  // Dugme perioda koje odgovara trenutnom od-do je uključeno; polja Od i Do uvijek pokazuju period.
  function osvjeziPeriod() {
    const f = filteri[0];
    const x = periodFiltera(f);
    const prikaz = prikazPerioda();
    el.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.period === x?.k)));
    el.querySelectorAll('[data-p]').forEach((input) => {
      if (document.activeElement !== input) input.value = prikaziDatum(prikaz[input.dataset.p]);
      input.classList.remove('is-error');
      input.classList.toggle('is-on', !x && !!f[input.dataset.p]);
    });
  }

  // Od / Do: upis (18.12.26, 18.12 ili 18) ili izbor u kalendaru koji se otvori klikom na polje.
  function vezatiDatum(input) {
    const kraj = input.dataset.p;
    const primijeni = (iso) => {
      const f = { k: 'datum', od: filteri[0].od || '', do: filteri[0].do || '' };
      f[kraj] = iso || '';
      if (f.od && f.do && f.od > f.do) [f.od, f.do] = [f.do, f.od];
      filteri[0] = f;
      input.value = prikaziDatum(f[kraj]);
      osvjeziPeriod();
      promjena(false);
    };
    const potvrdi = () => {
      const p = unesiDatum(input.value);
      if (p.greska) { input.classList.add('is-error'); return; }
      if ((p.vrijednost || '') !== (prikazPerioda()[kraj] || '')) primijeni(p.vrijednost);
      else input.value = prikaziDatum(p.vrijednost);
    };
    const otvori = () => {
      const p = unesiDatum(input.value);
      kalendar.otvori(input, p.vrijednost || filteri[0][kraj] || null, (v) => { kalendar.zatvori(); primijeni(v); });
    };
    strelicaPolja(input, { otvoreno: () => kalendar.polje === input, otvori, zatvori: () => kalendar.zatvori() });
    input.addEventListener('focus', () => { if (!fokusBezListe()) otvori(); });
    input.addEventListener('click', () => { if (kalendar.polje !== input) otvori(); });
    input.addEventListener('input', () => {
      input.classList.remove('is-error');
      const p = unesiDatum(input.value);
      if (p.vrijednost && kalendar.polje === input) kalendar.kal.postavi(p.vrijednost);
    });
    input.addEventListener('blur', () => { if (kalendar.polje === input) kalendar.zatvori(); potvrdi(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); kalendar.zatvori(); potvrdi(); }
      if (e.key === 'Escape') { kalendar.zatvori(); input.value = prikaziDatum(prikazPerioda()[kraj]); input.classList.remove('is-error'); }
    });
  }

  // Dodani filteri (osim perioda) u redu ispod perioda; red se ne vidi dok ih nema.
  function crtajFiltere() {
    const af = el.querySelector('[data-af]');
    af.hidden = filteri.length < 2;
    af.innerHTML = `${filteri.map((f, i) => (i === 0 ? '' : `
      <span class="af-chip ${aktivan(f) ? 'is-on' : ''}">
        <button type="button" class="af-btn" data-af-i="${i}" aria-haspopup="dialog"><small>${kolona(f.k).naslov}</small><span>${escapeHtml(opisFiltera(f))}</span></button>
        <button type="button" class="af-x" data-af-x="${i}" aria-label="Ukloni filter ${kolona(f.k).naslov}" title="Ukloni filter">×</button>
      </span>`)).join('')}
      ${filteri.length > 2 ? '<button type="button" class="af-ponisti" data-af-ponisti>Ukloni sve filtere</button>' : ''}`;
    af.querySelectorAll('[data-af-i]').forEach((b) => b.addEventListener('click', () => otvoriFilter(Number(b.dataset.afI), b)));
    af.querySelectorAll('[data-af-x]').forEach((b) => b.addEventListener('click', () => {
      filteri.splice(Number(b.dataset.afX), 1);
      promjena(true);
    }));
    af.querySelector('[data-af-ponisti]')?.addEventListener('click', () => { filteri = filteri.slice(0, 1); promjena(true); });
  }

  function otvoriFilter(i, sidro) {
    if (meni.otvoren && meni.sidro === sidro) { meni.zatvori(); return; }
    const f = filteri[i];
    const ostali = provjera(filteri.filter((_, j) => j !== i));
    meni.otvori({
      sidro,
      filter: f,
      redovi: dohvatiRedove().filter(ostali),
      onChange: (nf) => {
        filteri[i] = nf;
        sidro.querySelector('span').textContent = opisFiltera(nf);
        sidro.parentElement.classList.toggle('is-on', aktivan(nf));
        promjena(false);
      },
      // Filter bez izbora se ukloni kad se meni zatvori.
      onClose: () => {
        if (i > 0 && filteri[i] && !aktivan(filteri[i])) { filteri.splice(i, 1); promjena(true); }
      },
    });
  }

  function promjena(filteriIznova) {
    sacuvaj();
    if (filteriIznova) crtajFiltere();
    crtajRezultate();
  }

  function crtajRezultate() {
    osvjeziPeriod();
    const svi = dohvatiRedove();
    const redovi = svi.filter(provjera(filteri));
    const p = zbir(redovi.filter((r) => vrsta(r) === 'p'));
    const r = zbir(redovi.filter((x) => vrsta(x) === 'r'));
    const jaja = redovi.filter((x) => (x.tdk || '').toLowerCase() === 'prihod jaja');
    const skoljki = jaja.filter((x) => (x.jm || '').trim().toLowerCase() === 'ško').reduce((s, x) => s + (x.kol ?? 0), 0);
    const komada = jaja.filter((x) => ['jaja', 'jaje'].includes((x.jm || '').trim().toLowerCase())).reduce((s, x) => s + (x.kol ?? 0), 0);
    const razlika = p.iznos - r.iznos;
    const dodatni = filteri.slice(1).filter(aktivan).length;
    el.querySelector('[data-sazetak]').textContent = `${opisFiltera(filteri[0]) === 'Sve' ? 'Sve godine' : `Period: ${opisFiltera(filteri[0])}`}${dodatni ? ` · ${dodatni === 1 ? '1 filter' : `${dodatni} filtera`}` : ''} · ${cijeli(redovi.length)} od ${cijeli(svi.length)} stavki`;
    const rez = el.querySelector('[data-rez]');
    if (!redovi.length) {
      rez.innerHTML = '<p class="prazno">Nema stavki za odabrani period i filtere.</p>';
      return;
    }
    rez.innerHTML = `
      <div class="kpis">
        <div class="kpi is-plus"><span>Prihodi</span><b>${km(p.iznos)} KM</b><small>naplaćeno ${km(p.placeno)} KM</small></div>
        <div class="kpi is-minus"><span>Rashodi</span><b>${km(r.iznos)} KM</b><small>plaćeno ${km(r.placeno)} KM</small></div>
        <div class="kpi ${razlika >= 0 ? 'is-plus' : 'is-minus'}"><span>Razlika</span><b>${km(razlika)} KM</b><small>prihodi minus rashodi</small></div>
        <div class="kpi"><span>Nenaplaćeno od kupaca</span><b>${km(p.dug)} KM</b><small>${p.visak >= 0.005 ? `još ${km(p.visak)} KM plaćeno unaprijed` : 'prihodi koji nisu plaćeni'}</small></div>
        <div class="kpi"><span>Neplaćeno dobavljačima</span><b>${km(r.dug)} KM</b><small>${r.visak >= 0.005 ? `još ${km(r.visak)} KM plaćeno unaprijed` : 'rashodi koji nisu plaćeni'}</small></div>
        ${jaja.length
    ? `<div class="kpi"><span>Prodana jaja</span><b>${broj(Math.round(skoljki * 10) / 10)} ško</b><small>${komada ? `i ${broj(komada)} pojedinačnih jaja` : 'konto prihod jaja'}</small></div>`
    : (() => { const k = kolicine(redovi); return `<div class="kpi"><span>Količina</span><b>${k[0] || '0'}</b><small>${k.length > 1 ? `i ${k.slice(1, 4).join(', ')}${k.length > 4 ? ' …' : ''}` : `${cijeli(redovi.length)} stavki`}</small></div>`; })()}
      </div>
      <div class="panels">
        <section class="panel panel-wide"><h2>Prihodi i rashodi po mjesecima</h2>${grafMjeseci(redovi)}</section>
        ${panelDugovanja(redovi, 'p')}
        ${panelDugovanja(redovi, 'r')}
        <section class="panel panel-wide"><h2>Po kontima</h2><p class="sub">Kao izvještaj „Pregled troškova” u Accessu, samo što „Nije plaćeno” pokazuje stvarni dug: uplate unaprijed su odbijene.</p>${tabelaKonta(redovi)}</section>
        <section class="panel panel-wide"><h2>Po opisu</h2>${tabelaOpis(redovi)}</section>
        <section class="panel"><h2>Način isplate</h2>${(() => {
          const g = grupisi(redovi, (x) => x.nisp).sort((a, b) => b.iznos - a.iznos);
          return `<table class="table"><thead><tr><th>Način</th><th class="num">Stavki</th><th class="num">Iznos</th><th class="num">Plaćeno</th></tr></thead><tbody>${g.map((x) => red([escapeHtml(x.k || '(prazno)'), cijeli(x.n), km(x.iznos), km(x.placeno)])).join('')}</tbody></table>`;
        })()}</section>
        <section class="panel"><h2>Odakle su plaćeni rashodi</h2>
          <table class="table"><thead><tr><th>Izvor</th><th class="num">Iznos</th></tr></thead><tbody>
            ${red(['Iz prihoda', km(r.iz1)])}${red(['Hujdur', km(r.iz2)])}${red(['Fulurija', km(r.iz3)])}
          </tbody><tfoot>${red(['Ukupno plaćeno', km(r.placeno)])}</tfoot></table></section>
        <section class="panel"><h2>Najveći kupci</h2>${tabelaTop(redovi.filter((x) => vrsta(x) === 'p'), 'Kupac')}</section>
        <section class="panel"><h2>Najveći dobavljači</h2>${tabelaTop(redovi.filter((x) => vrsta(x) === 'r'), 'Dobavljač')}</section>
      </div>`;
  }

  // Filteri iz tabele (dugme "Analitika za ovo"): period iz filtera datuma, ostali kako jesu.
  function postaviFiltere(lista) {
    const datum = lista.find((f) => f.k === 'datum') || { k: 'datum', od: '', do: '', p: 'sve' };
    filteri = [datum, ...lista.filter((f) => f.k !== 'datum')];
    sacuvaj();
  }

  return { crtaj, postaviFiltere };
}
