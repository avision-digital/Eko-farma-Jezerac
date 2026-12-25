/* Štampa fakture na A4: zaglavlje iz Postavki, kupac, stavke, ukupno, potpisi i podnožje. */
import { escapeHtml as h, km } from './format.js';
import { obracun, ukupno, oznaka, jePredracun } from './faktura.js';

const datum = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}.`; };
const redovi = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
const kol = (n) => String(Math.round((n || 0) * 1000) / 1000).replace('.', ',');

export function htmlFakture(f, p) {
  const k = f.kupac || {};
  const saRabatom = f.stavke.some((s) => s.rabat);
  const [prvi, ...ostali] = redovi(p.zaglavlje);
  const fis = f.fiskalni ? `br. ${h(f.fiskalni.broj)}${f.fiskalni.datum ? `, ${h(f.fiskalni.datum)}` : ''}${f.fiskalni.vrijeme ? ` ${h(f.fiskalni.vrijeme)}` : ''}` : '';
  const stavke = f.stavke.map((s, i) => {
    const o = obracun(s);
    return `<tr><td class="c">${i + 1}.</td><td>${h(s.opis)}</td><td class="c">${h(s.jm)}</td><td class="n">${kol(s.kol)}</td><td class="n">${km(s.cijena)}</td>`
      + `${saRabatom ? `<td class="n">${km(o.iznos)}</td><td class="n">${s.rabat ? `${String(s.rabat).replace('.', ',')}%` : ''}</td>` : ''}<td class="n">${km(o.ukupno)}</td></tr>`;
  }).join('');
  const kupac = [k.adresa, [k.postanskiBroj, k.mjesto].filter(Boolean).join(' '), k.zemlja].filter(Boolean).map(h).join('<br>');
  return `
  <article class="fs">
    <header class="fs-glava">
      <img src="/assets/img/logo-320.webp" alt="" width="320" height="177">
      <div class="fs-firma">${prvi ? `<b>${h(prvi)}</b>` : ''}${ostali.map((x) => `<span>${h(x)}</span>`).join('')}</div>
    </header>
    <section class="fs-info">
      <div class="fs-kupac">
        <small>Kupac</small>
        <b>${h(k.naziv) || '&nbsp;'}</b>
        ${kupac ? `<span>${kupac}</span>` : ''}
        ${k.idBroj ? `<span>ID broj: ${h(k.idBroj)}</span>` : ''}
        ${k.pdvBroj ? `<span>PDV broj: ${h(k.pdvBroj)}</span>` : ''}
      </div>
      <div class="fs-podaci">
        <h1>${jePredracun(f) ? 'Predračun' : 'Faktura'} br. ${h(oznaka(f))}</h1>
        <dl>
          <dt>Datum fakture</dt><dd>${datum(f.datum)}</dd>
          ${f.datumIsp ? `<dt>Datum isporuke</dt><dd>${datum(f.datumIsp)}</dd>` : ''}
          ${p.mjesto ? `<dt>Mjesto izdavanja</dt><dd>${h(p.mjesto)}</dd>` : ''}
          <dt>Način plaćanja</dt><dd>${h(f.placanje)}</dd>
          ${fis ? `<dt>Fiskalni račun</dt><dd>${fis}</dd>` : ''}
        </dl>
      </div>
    </section>
    <table class="fs-stavke">
      <thead><tr><th class="c">R.br.</th><th>Opis</th><th class="c">J.m.</th><th class="n">Količina</th><th class="n">Cijena</th>${saRabatom ? '<th class="n">Iznos</th><th class="n">Rabat</th>' : ''}<th class="n">Ukupno</th></tr></thead>
      <tbody>${stavke}</tbody>
    </table>
    <div class="fs-ukupno"><span>Ukupno za plaćanje</span><b>${km(ukupno(f.stavke))} KM</b></div>
    ${p.pdvTekst ? `<p class="fs-pdv">${h(p.pdvTekst)}</p>` : ''}
    ${f.napomena ? `<p class="fs-napomena"><b>Napomena:</b> ${h(f.napomena).replace(/\n/g, '<br>')}</p>` : ''}
    <div class="fs-potpisi"><div><span>Fakturisao</span></div><div class="fs-mp">M.P.</div><div><span>Primio</span></div></div>
    ${redovi(p.podnozje).length ? `<footer class="fs-dno">${redovi(p.podnozje).map(h).join('<br>')}</footer>` : ''}
  </article>`;
}

// Štampa samo fakture (klasa djeluje samo na papiru, ekran ostaje isti). Ime PDF-a je broj fakture.
export function stampaj(f, p) {
  let el = document.querySelector('[data-stampa]');
  if (!el) { el = document.createElement('div'); el.className = 'stampa'; el.dataset.stampa = ''; document.body.append(el); }
  el.innerHTML = htmlFakture(f, p);
  const prije = document.title;
  document.title = `Faktura ${oznaka(f).replace('/', '-')}`;
  document.documentElement.classList.add('stampa-faktura');
  const kraj = () => {
    document.documentElement.classList.remove('stampa-faktura');
    document.title = prije;
    window.removeEventListener('afterprint', kraj);
    document.removeEventListener('pointerdown', kraj);
  };
  window.addEventListener('afterprint', kraj);
  document.addEventListener('pointerdown', kraj);
  // Logo mora biti učitan prije štampe.
  const img = el.querySelector('img');
  if (img.complete) window.print(); else { img.onload = () => window.print(); img.onerror = () => window.print(); }
}
