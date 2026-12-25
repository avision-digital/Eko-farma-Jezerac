/*
 * Štampa fakture na A4, ista kao izvještaj "Faktura_bez_pdv" iz Accessa: isti obrazac u pozadini, isti font,
 * isti položaj svakog polja. Mjere su u twipima (1/1440 inča), prepisane iz tog izvještaja, od margine lista,
 * a desne ivice okvira i red s potpisom su izmjereni na njegovom prikazu za štampu.
 * Na sljedećim listovima se, kao u Accessu, ponavljaju pozadina, zaglavlje kolona i podnožje.
 */
import { escapeHtml as h, km } from './format.js';
import { obracun, ukupno, oznaka } from './faktura.js';

const LIST = { w: 11906, h: 16838, lijevo: 284, gore: 284, dole: 567 };
const GLAVA = 7550; // naslov, kupac i podaci, samo na prvom listu
const KOLONE = 534; // zaglavlje kolona, na svakom listu
const MEMORANDUM = 3100; // logo i kontakt na obrascu: na sljedećim listovima tabela počinje ispod njih (u Accessu bi išla preko)
const PODNOZJE = 307; // na dnu svakog lista
const PROSTOR = LIST.h - LIST.gore - LIST.dole - PODNOZJE;

const inc = (n) => `${Math.round((n / 1440) * 1e5) / 1e5}in`;
const mjesto = (l, t, w, v) => `left:${inc(l)};top:${inc(t)};width:${inc(w)}${v ? `;height:${inc(v)}` : ''}`;
const polje = (l, t, w, v, klase, sadrzaj) => `<div class="${klase}" style="${mjesto(l, t, w, v)}">${sadrzaj}</div>`;
const datum = (iso) => (iso ? iso.split('-').reverse().join('.') : ''); // 23.12.2026
const kol = (n) => String(Math.round((n || 0) * 1000) / 1000).replace('.', ',');
const uRedove = (t) => h(t).replace(/\n/g, '<br>');

function glava(f, p) {
  const k = f.kupac || {};
  const podaci = [
    [5307, 'Datum:', datum(f.datum)], [5619, 'Mjesto:', p.mjesto], [5927, 'Datum isporuke:', datum(f.datumIsp)],
    [6234, 'Broj fiskalnog računa:', f.fiskalni?.broj], [6546, 'Plaćanje:', f.placanje],
  ];
  const kupac = [k.adresa, k.mjesto, k.idBroj && `ID: ${k.idBroj}`, k.pdvBroj && k.pdvBroj !== '-' && `PDV: ${k.pdvBroj}`];
  // Bez fiskalnog broja Access piše "Predračun broj".
  return `<div class="fp-glava" style="height:${inc(GLAVA)}">
    ${polje(1224, 3672, 8868, 864, 'fp-naslov', `${f.fiskalni?.broj ? 'Račun' : 'Predračun'} broj ${h(oznaka(f))}`)}
    <div class="fp-kupac" style="${mjesto(5604, 4872, 4954)};min-height:${inc(2088)};padding:${inc(161)} ${inc(330)} 0 ${inc(277)}">
      <b style="min-height:${inc(660)}">${h(k.naziv)}</b>${kupac.map((x, i) => (x || i < 3 ? `<b style="min-height:${inc(300)}">${h(x || '')}</b>` : '')).join('')}
    </div>
    ${podaci.map(([t, n, v]) => polje(1224, t, 1935, 0, 'fp-jedan', n) + polje(3238, t - 4, 2487, 0, 'fp-jedan b', h(v ?? ''))).join('')}
  </div>`;
}

const kolone = () => `<div class="fp-kolone" style="height:${inc(KOLONE)}">
    <i class="fp-okvir" style="${mjesto(1035, 0, 9544, 534)}"></i>
    ${[[1224, 441, '', 'Rb'], [1722, 3867, '', 'Opis'], [5669, 885, ' c', 'Jm'], [6614, 885, ' c', 'Količina'], [7560, 1236, ' d', 'Cijena<br>bez PDV'], [8844, 1632, ' d', 'Vrijednost<br>bez PDV']].map(([l, w, k, n]) => polje(l, 0, w, 0, `b${k}`, n)).join('')}
  </div>`;

function stavka(s, i) {
  const [rb, jm, ko, cj, iz] = [[1226, 429, '', `${i + 1}.`], [5671, 873, ' c', h(s.jm)], [6616, 873, ' c', kol(s.kol)], [7561, 1227, ' d', `${km(s.cijena)} KM`], [8848, 1617, ' d', `${km(obracun(s).ukupno)} KM`]]
    .map(([l, w, k, n]) => polje(l, 79, w, 0, `fp-jedan${k}`, n));
  return `<div class="fp-stavka" style="min-height:${inc(564)};padding:${inc(79)} 0 ${inc(53)} ${inc(1724)}">
    <i class="fp-stranice" style="left:${inc(1035)};width:${inc(9544)}"></i>${rb}<div class="fp-opis" style="width:${inc(3855)};min-height:${inc(432)}">${uRedove(s.opis)}</div>${jm}${ko}${cj}${iz}
  </div>`;
}

function zbir(f, p) {
  const iznos = `${km(ukupno(f.stavke))} KM`;
  const napomena = [p.pdvTekst, f.napomena].map((x) => String(x || '').trim()).filter(Boolean).map(uRedove).join('<br>');
  return `<div class="fp-zbir">
    <div class="fp-ukupno" style="height:${inc(1536)}"><i class="fp-okvir" style="${mjesto(6372, 0, 4207, 1013)}"></i>
      ${[[48, 'Ukupan iznos bez PDV:', iznos], [360, 'Ukupan iznos PDV (0%):', '0,00 KM'], [672, 'Ukupno za platiti:', iznos]].map(([t, n, v]) => polje(6540, t, 2228, 0, 'fp-jedan b', n) + polje(8768, t, 1710, 0, 'fp-jedan b d', v)).join('')}
    </div>
    <div class="fp-napomena" style="margin-left:${inc(1224)};width:${inc(9267)};min-height:${inc(252)}">${napomena}</div>
    <div class="fp-potpis" style="height:${inc(884)}">
      ${polje(4230, 318, 1875, 0, 'c', 'M.P.')}${polje(7802, 313, 1875, 0, 'c', 'Potpis')}<i class="fp-crta" style="${mjesto(7750, 872, 1999)}"></i>
    </div>
  </div>`;
}

const list = (sadrzaj, p) => `<section class="fp" style="width:${inc(LIST.w)};height:${inc(LIST.h - 6)}">
    <img src="/admin/img/faktura-obrazac.png" alt="" style="${mjesto(284, 284, 11338, 14371)}">
    <div class="fp-sadrzaj" style="left:${inc(LIST.lijevo)};top:${inc(LIST.gore)}">${sadrzaj}</div>
    <div class="fp-dno" style="${mjesto(LIST.lijevo + 94, LIST.h - LIST.dole - PODNOZJE + 97, 10346)}">${h(p.podnozje).replace(/\s*\n\s*/g, ', ')}</div>
  </section>`;

// visina(html) vraća visinu dijela u twipima: opis, naziv kupca i napomena mogu biti u više redova.
export function htmlFakture(f, p, visina) {
  const listovi = [];
  let dijelovi = [glava(f, p), kolone()];
  let ostalo = PROSTOR - GLAVA - KOLONE;
  const dodaj = (html) => {
    const v = visina(html);
    if (v > ostalo + 2) { listovi.push(dijelovi); dijelovi = [`<div style="height:${inc(MEMORANDUM)}"></div>`, kolone()]; ostalo = PROSTOR - MEMORANDUM - KOLONE; }
    dijelovi.push(html);
    ostalo -= v;
  };
  f.stavke.forEach((s, i) => dodaj(stavka(s, i)));
  dodaj(zbir(f, p));
  listovi.push(dijelovi);
  return listovi.map((d) => list(d.join(''), p)).join('');
}

// Telefoni nemaju Cambriju, a zamjenski font zna biti širi: tada se slova smanje taman toliko da sve ostane na svom mjestu.
const UZORAK = 'Broj fiskalnog računa: Ukupan iznos bez PDV: 0123456789';
const SIRINA_CAMBRIA = 2502.6; // širina uzorka u Cambriji od 100px
function uskladiFont(porodica = 'Cambria, Caladea, "Times New Roman", serif') {
  const c = document.createElement('canvas').getContext('2d');
  c.font = `100px ${porodica}`;
  const k = SIRINA_CAMBRIA / c.measureText(UZORAK).width;
  document.documentElement.style.setProperty('--fp-k', k < 0.995 ? k.toFixed(3) : '1');
}

// Gotovi A4 listovi, isti na ekranu (dugme s lupom u listi) i na papiru.
export function listoviFakture(f, p) {
  uskladiFont();
  const mjera = document.createElement('div');
  mjera.className = 'stampa-mjera fp';
  mjera.style.width = inc(LIST.w);
  document.body.append(mjera);
  const html = htmlFakture(f, p, (dio) => { mjera.innerHTML = dio; return mjera.getBoundingClientRect().height * 15; });
  mjera.remove();
  return html;
}

// Štampa samo fakture (klasa djeluje samo na papiru, ekran ostaje isti). Ime PDF-a je broj fakture.
export async function stampaj(f, p) {
  let el = document.querySelector('[data-stampa]');
  if (!el) { el = document.createElement('div'); el.className = 'stampa'; el.dataset.stampa = ''; document.body.append(el); }
  // Margine lista su nula samo dok se štampa faktura: obrazac ima svoje, a preglednik ne dodaje adresu i datum.
  el.innerHTML = `<style>@page { size: A4 portrait; margin: 0; }</style>${listoviFakture(f, p)}`;
  const prije = document.title;
  document.title = `Faktura ${oznaka(f).replace('/', '-')}`;
  document.documentElement.classList.add('stampa-faktura');
  const kraj = () => {
    document.documentElement.classList.remove('stampa-faktura');
    document.title = prije;
    el.querySelector('style')?.remove(); // Pregled se štampa sa svojim marginama
    window.removeEventListener('afterprint', kraj);
    document.removeEventListener('pointerdown', kraj);
  };
  window.addEventListener('afterprint', kraj);
  document.addEventListener('pointerdown', kraj);
  await Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); // obrazac mora biti učitan prije štampe
  window.print();
}
