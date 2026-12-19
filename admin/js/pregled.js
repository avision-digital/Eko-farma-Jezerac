/*
 * Pregled: statistika za odabrani period i izvještaj po kontima (isti kao izvještaj "troskovi1" u Accessu:
 * konto, iznos, plaćeno, iz pazara, iz kredita, iz zajma, nije plaćeno, sa zbirom).
 * Prihod je red čiji PR počinje s "p" (pb, pbd), rashod s "r" (rb, rbd).
 */
import { prikaziDatum, unesiDatum, danasIso, km, kratko, broj, escapeHtml } from './format.js';

const MJESECI = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const iznos = (r) => (r.cjn ?? 0) * (r.kol ?? 0);
const vrsta = (r) => (r.pr || '').toLowerCase().startsWith('p') ? 'p' : (r.pr || '').toLowerCase().startsWith('r') ? 'r' : null;
const pad = (n) => String(n).padStart(2, '0');

function periodi() {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth();
  const kraj = (yy, mm) => `${yy}-${pad(mm + 1)}-${pad(new Date(yy, mm + 1, 0).getDate())}`;
  const pm = m === 0 ? 11 : m - 1;
  const py = m === 0 ? y - 1 : y;
  return [
    { k: 'mjesec', naziv: 'Ovaj mjesec', od: `${y}-${pad(m + 1)}-01`, do: kraj(y, m) },
    { k: 'prosli', naziv: 'Prošli mjesec', od: `${py}-${pad(pm + 1)}-01`, do: kraj(py, pm) },
    { k: 'godina', naziv: 'Ova godina', od: `${y}-01-01`, do: `${y}-12-31` },
    { k: 'proslaGodina', naziv: 'Prošla godina', od: `${y - 1}-01-01`, do: `${y - 1}-12-31` },
    { k: 'sve', naziv: 'Sve', od: '', do: '' },
  ];
}

function zbir(redovi) {
  const z = { iznos: 0, placeno: 0, iz1: 0, iz2: 0, iz3: 0, nije: 0, n: 0 };
  for (const r of redovi) {
    const i = iznos(r);
    z.iznos += i; z.placeno += r.isplata ?? 0; z.iz1 += r.iz1 ?? 0; z.iz2 += r.iz2 ?? 0; z.iz3 += r.iz3 ?? 0;
    z.nije += i - (r.isplata ?? 0); z.n += 1;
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
  return [...mapa.entries()].map(([k, rr]) => ({ k, ...zbir(rr) }));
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
  const glava = '<thead><tr><th>Konto</th><th class="num">Iznos</th><th class="num">Plaćeno</th><th class="num">Iz pazara</th><th class="num">Iz kredita</th><th class="num">Iz zajma</th><th class="num">Nije plaćeno</th></tr></thead>';
  let tijelo = '';
  for (const [v, naziv] of [['p', 'Prihodi'], ['r', 'Rashodi'], [null, 'Bez oznake PR']]) {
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
  return `<table class="table"><thead><tr><th>${naslov}</th><th class="num">Stavki</th><th class="num">Iznos</th><th class="num">Nije plaćeno</th></tr></thead><tbody>${g.map((x) => red([escapeHtml(x.k), x.n, km(x.iznos), km(x.nije)])).join('')}</tbody></table>`;
}

export function napraviPregled(el, dohvatiRedove) {
  let od = `${new Date().getFullYear()}-01-01`;
  let doDatuma = `${new Date().getFullYear()}-12-31`;
  let odabrano = 'godina';

  function crtaj() {
    const svi = dohvatiRedove();
    const redovi = svi.filter((r) => (!od || (r.datum && r.datum >= od)) && (!doDatuma || (r.datum && r.datum <= doDatuma)));
    const p = zbir(redovi.filter((r) => vrsta(r) === 'p'));
    const r = zbir(redovi.filter((x) => vrsta(x) === 'r'));
    const jaja = redovi.filter((x) => (x.tdk || '').toLowerCase() === 'prihod jaja');
    const skoljki = jaja.filter((x) => (x.jm || '').trim().toLowerCase() === 'ško').reduce((s, x) => s + (x.kol ?? 0), 0);
    const komada = jaja.filter((x) => ['jaja', 'jaje'].includes((x.jm || '').trim().toLowerCase())).reduce((s, x) => s + (x.kol ?? 0), 0);
    const razlika = p.iznos - r.iznos;
    const naslovPerioda = od || doDatuma ? `${od ? prikaziDatum(od) : 'početka'} – ${doDatuma ? prikaziDatum(doDatuma) : 'danas'}` : 'sve godine';

    el.innerHTML = `
      <div class="pregled-head">
        <div><h1>Pregled</h1><p class="sub" style="margin-top:6px">Period: ${naslovPerioda} · ${redovi.length} stavki</p></div>
        <div class="period">
          <div class="chips" role="group" aria-label="Period">${periodi().map((x) => `<button class="chip" type="button" data-period="${x.k}" aria-pressed="${odabrano === x.k}">${x.naziv}</button>`).join('')}</div>
          <div class="field"><label for="p-od">Od</label><input class="input" id="p-od" value="${od ? prikaziDatum(od) : ''}" placeholder="dd.mm.gg" autocomplete="off"></div>
          <div class="field"><label for="p-do">Do</label><input class="input" id="p-do" value="${doDatuma ? prikaziDatum(doDatuma) : ''}" placeholder="dd.mm.gg" autocomplete="off"></div>
          <button class="btn btn-ghost print-btn" type="button" data-print>Ispiši</button>
        </div>
      </div>
      <div class="kpis">
        <div class="kpi is-plus"><span>Prihodi</span><b>${km(p.iznos)} KM</b><small>naplaćeno ${km(p.placeno)} KM</small></div>
        <div class="kpi is-minus"><span>Rashodi</span><b>${km(r.iznos)} KM</b><small>plaćeno ${km(r.placeno)} KM</small></div>
        <div class="kpi ${razlika >= 0 ? 'is-plus' : 'is-minus'}"><span>Razlika</span><b>${km(razlika)} KM</b><small>prihodi minus rashodi</small></div>
        <div class="kpi"><span>Nenaplaćeno od kupaca</span><b>${km(p.nije)} KM</b><small>prihodi koji nisu plaćeni</small></div>
        <div class="kpi"><span>Neplaćeno dobavljačima</span><b>${km(r.nije)} KM</b><small>rashodi koji nisu plaćeni</small></div>
        <div class="kpi"><span>Prodana jaja</span><b>${broj(Math.round(skoljki * 10) / 10)} ško</b><small>${komada ? `i ${broj(komada)} pojedinačnih jaja` : 'konto prihod jaja'}</small></div>
      </div>
      <div class="panels">
        <section class="panel panel-wide"><h2>Prihodi i rashodi po mjesecima</h2>${grafMjeseci(redovi)}</section>
        <section class="panel panel-wide"><h2>Po kontima</h2><p class="sub">Isto kao izvještaj „Pregled troškova” u Accessu.</p>${tabelaKonta(redovi)}</section>
        <section class="panel"><h2>Način isplate</h2>${(() => {
          const g = grupisi(redovi, (x) => x.nisp).sort((a, b) => b.iznos - a.iznos);
          return `<table class="table"><thead><tr><th>Način</th><th class="num">Stavki</th><th class="num">Iznos</th><th class="num">Plaćeno</th></tr></thead><tbody>${g.map((x) => red([escapeHtml(x.k || '(prazno)'), x.n, km(x.iznos), km(x.placeno)])).join('')}</tbody></table>`;
        })()}</section>
        <section class="panel"><h2>Odakle su plaćeni rashodi</h2>
          <table class="table"><thead><tr><th>Izvor</th><th class="num">Iznos</th></tr></thead><tbody>
            ${red(['Iz pazara', km(r.iz1)])}${red(['Iz kredita', km(r.iz2)])}${red(['Iz zajma', km(r.iz3)])}
          </tbody><tfoot>${red(['Ukupno plaćeno', km(r.placeno)])}</tfoot></table></section>
        <section class="panel"><h2>Najveći kupci</h2>${tabelaTop(redovi.filter((x) => vrsta(x) === 'p'), 'Kupac')}</section>
        <section class="panel"><h2>Najveći dobavljači</h2>${tabelaTop(redovi.filter((x) => vrsta(x) === 'r'), 'Dobavljač')}</section>
      </div>`;

    el.querySelectorAll('[data-period]').forEach((b) => b.addEventListener('click', () => {
      const x = periodi().find((pp) => pp.k === b.dataset.period);
      od = x.od; doDatuma = x.do; odabrano = x.k;
      crtaj();
    }));
    for (const [id, postavi] of [['p-od', (v) => { od = v; }], ['p-do', (v) => { doDatuma = v; }]]) {
      const input = el.querySelector(`#${id}`);
      input.addEventListener('change', () => {
        const pr = unesiDatum(input.value);
        if (pr.greska) { input.classList.add('is-error'); return; }
        postavi(pr.vrijednost || '');
        odabrano = '';
        crtaj();
      });
    }
    el.querySelector('[data-print]').addEventListener('click', () => window.print());
  }

  return { crtaj, danas: danasIso };
}
