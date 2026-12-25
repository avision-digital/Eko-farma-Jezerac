/*
 * Tab Fakture u CRM-u, po uzoru na Access program "Fakturisanje":
 * lista faktura, faktura (kupac, stavke, napomena, štampa, Kopiraj), kupci, artikli,
 * kasa (fiskalni račun, Zaključi kasu, Mjesečni izvještaj, Unos gotovine) i postavke (podnožje, tekstovi, prvi broj).
 *
 * Faktura se sprema sama, malo poslije svake izmjene. Fiskalizovana faktura je zaključana,
 * a otključava je olovka u listi (Ispravak fakture, kao u Accessu).
 */
import { escapeHtml as h, km, prikaziDatum, unesiDatum, danasIso, unesiBroj, cijeli } from './format.js';
import { KalendarPolje } from './kalendar.js';
import { pratiSkrol } from './ui.js';
import { noviId, mjesecOd } from './podaci.js';
import { r2, obracun, ukupno, oznaka, PLACANJE, ZADANE_POSTAVKE, prazanKupac, praznaStavka, praznaStavkaJe, novaFaktura, jePredracun } from './faktura.js';
import { stampaj, listoviFakture } from './faktura-stampa.js';
import {
  GreskaKase, NepoznatIshod, KOMANDE, ZADANA_ADRESA, napraviKasu, cijenaKase, faliKupcu,
  noviBrojZahtjeva, ispravanKupac, folderPodrzan, izaberiFolder,
} from './tring.js';
import { ukrasiIzbore } from './izbor.js';
import { strelicaPolja, fokusBezListe, rastegni, rastegniSve } from './polja.js';

const POGLEDI = [['lista', 'Fakture'], ['kupci', 'Kupci'], ['artikli', 'Artikli'], ['kasa', 'Kasa'], ['postavke', 'Postavke']];
const KUPAC_POLJA = [['naziv', 'Naziv'], ['idBroj', 'ID broj'], ['pdvBroj', 'PDV broj'], ['adresa', 'Adresa'], ['postanskiBroj', 'Poštanski broj'], ['mjesto', 'Mjesto'], ['zemlja', 'Zemlja']];
const KASA_KLJUC = 'crm-kasa';
const DNEVNIK_KLJUC = 'crm-kasa-dnevnik';
const sada = () => new Date().toISOString();
const pad = (n) => String(n).padStart(2, '0');
const unosBroja = (n, dec = 0) => (n === null || n === undefined || n === '' ? '' : (dec ? Number(n).toFixed(dec) : String(Math.round(n * 1000) / 1000)).replace('.', ','));
const mala = (s) => String(s || '').trim().toLocaleLowerCase('bs');
const ocisti = (o) => JSON.parse(JSON.stringify(o));
// 1 faktura, 2 fakture, 5 faktura, 21 faktura, 22 fakture
const rijecFaktura = (n) => (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'fakture' : 'faktura');
const citajLokalno = (k, z) => { try { return JSON.parse(localStorage.getItem(k)) ?? z; } catch { return z; } };

export function napraviFakture({ el, pozadina, status, potvrdi }) {
  const S = {
    ucitano: false, fakture: [], kupci: {}, artikli: {}, postavke: {},
    pogled: 'lista', q: '', godina: String(new Date().getFullYear()), samo: 'sve', kq: '', aq: '',
    f: null, fNova: false, fDirana: false, fMjesec: null, fKupac: null, ispravka: false, timer: 0, spremanje: Promise.resolve(),
  };
  const P = () => ({ ...ZADANE_POSTAVKE, ...S.postavke });
  const kasaLokalno = () => citajLokalno(KASA_KLJUC, {});
  const kasa = napraviKasu(() => kasaLokalno());
  // Iznos fiskalnog računa: kasa prima cijene s 2 decimale, pa može biti koji fening manji od fakture.
  const iznosKase = (stavke) => ukupno(stavke.map((s) => ({ ...s, cijena: cijenaKase(s.cijena, kasa.nacin()) })));
  const kalendar = new KalendarPolje();
  const combo = napraviCombo();
  window.addEventListener('scroll', () => { if (kalendar.otvoren) kalendar.smjesti(); if (combo.otvoren) combo.smjesti(); }, { passive: true, capture: true });
  window.addEventListener('beforeunload', (e) => { if (S.timer) { e.preventDefault(); e.returnValue = ''; } });

  el.innerHTML = `
    <div class="fak">
      <div class="skrol-okvir chips-okvir fak-nav-okvir">
        <nav class="chips fak-nav" aria-label="Fakture">${POGLEDI.map(([k, n]) => `<button class="chip" type="button" data-pogled="${k}" aria-pressed="false">${n}</button>`).join('')}</nav>
      </div>
      <div data-v></div>
    </div>
    <div class="zbirovi fak-dno" data-dno role="group" aria-label="Zbir prikazanih faktura" hidden><div class="skrol-okvir zb-okvir"><div class="zb-traka"></div></div></div>
    <dialog class="dialog fak-dialog" data-fd></dialog>
    <dialog class="dialog dok" data-dok-prozor aria-label="Dokument"></dialog>`;
  pratiSkrol(el.querySelector('.fak-nav-okvir'), el.querySelector('.fak-nav'));
  const V = el.querySelector('[data-v]');
  const dno = el.querySelector('[data-dno]');
  const dnoTraka = dno.querySelector('.zb-traka');
  const dnoSjene = pratiSkrol(dno.firstElementChild, dnoTraka);
  const dlg = el.querySelector('[data-fd]');
  const dok = el.querySelector('[data-dok-prozor]');
  el.querySelectorAll('[data-pogled]').forEach((b) => b.addEventListener('click', () => idi(b.dataset.pogled)));

  /* ---------- Učitavanje i navigacija ---------- */

  async function otvori() {
    if (!S.ucitano) {
      V.innerHTML = '<p class="prazno">Učitavam fakture…</p>';
      try {
        Object.assign(S, await pozadina.ucitajFakture());
        S.ucitano = true;
      } catch (e) {
        console.error(e);
        V.innerHTML = e?.code === 'permission-denied'
          ? '<p class="prazno">Baza još ne dozvoljava fakture: u Firebase konzoli (Firestore, Rules) treba dodati pravilo za fakture iz datoteke firestore.rules.</p>'
          : '<p class="prazno">Fakture se nisu učitale. Provjerite internet i osvježite stranicu.</p>';
        status('Učitavanje faktura nije uspjelo', true);
        return;
      }
    }
    crtaj();
  }

  async function idi(pogled) {
    if (S.pogled === 'faktura') await zatvoriFakturu();
    S.pogled = pogled;
    crtaj();
    window.scrollTo(0, 0);
  }

  function crtaj() {
    kalendar.zatvori();
    combo.zatvori();
    const aktivan = S.pogled === 'faktura' ? 'lista' : S.pogled;
    el.querySelectorAll('[data-pogled]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pogled === aktivan)));
    dno.hidden = S.pogled !== 'lista'; // zbir na dnu ekrana ide samo uz listu faktura
    ({ lista: crtajListu, faktura: crtajFakturu, kupci: crtajKupce, artikli: crtajArtikle, kasa: crtajKasu, postavke: crtajPostavke })[S.pogled]();
    ukrasiIzbore(el);
  }

  /* ---------- Lista faktura ---------- */

  const godine = () => [...new Set([String(new Date().getFullYear()), ...S.fakture.map((f) => String(f.godina))])].sort().reverse();
  const poRedu = (a, b) => (b.godina - a.godina) || (b.broj - a.broj) || String(b.datum).localeCompare(String(a.datum));

  function filtrirane() {
    const q = mala(S.q);
    return S.fakture.filter((f) => {
      if (S.godina !== 'sve' && String(f.godina) !== S.godina) return false;
      if (S.samo === 'bez' && (f.fiskalni || f.reklamirani || jePredracun(f))) return false;
      if (S.samo === 'fis' && !f.fiskalni) return false;
      if (!q) return true;
      return [oznaka(f), f.kupac?.naziv, f.fiskalni?.broj, f.napomena, ...(f.stavke || []).map((s) => s.opis)].some((x) => mala(x).includes(q));
    }).sort(poRedu);
  }

  function crtajListu() {
    V.innerHTML = `
      <div class="fak-head">
        <div><h1>Fakture</h1><p class="sub" data-sazetak></p></div>
        <button class="btn btn-orange" type="button" data-nova><span class="plus" aria-hidden="true"></span>Nova faktura</button>
      </div>
      <div class="fak-alat">
        <input class="input" type="search" placeholder="Traži broj, kupca ili stavku" aria-label="Traži fakture" data-q value="${h(S.q)}">
        <select class="input" aria-label="Godina" data-godina>
          ${godine().map((g) => `<option value="${g}"${S.godina === g ? ' selected' : ''}>${g}.</option>`).join('')}
          <option value="sve"${S.godina === 'sve' ? ' selected' : ''}>Sve godine</option>
        </select>
        <div class="chips" role="group" aria-label="Fiskalizacija">
          ${[['sve', 'Sve'], ['bez', 'Bez fiskalnog'], ['fis', 'Fiskalizovane']].map(([k, n]) => `<button class="chip" type="button" data-samo="${k}" aria-pressed="${S.samo === k}">${n}</button>`).join('')}
        </div>
      </div>
      <div class="panel fak-lista" data-lista></div>`;
    V.querySelector('[data-nova]').addEventListener('click', () => novaFakturaOtvori());
    V.querySelector('[data-q]').addEventListener('input', (e) => { S.q = e.target.value; crtajRedove(); });
    V.querySelector('[data-godina]').addEventListener('change', (e) => { S.godina = e.target.value; crtajRedove(); });
    V.querySelectorAll('[data-samo]').forEach((b) => b.addEventListener('click', () => {
      S.samo = b.dataset.samo;
      V.querySelectorAll('[data-samo]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      crtajRedove();
    }));
    crtajRedove();
  }

  function stanjeFakture(f) {
    if (f.reklamirani) return `<span class="fak-oznaka is-rek">Reklamiran${f.reklamirani.broj ? ` (${h(f.reklamirani.broj)})` : ''}</span>`;
    if (f.fiskalni) return `<span class="fak-oznaka is-fis">${h(f.fiskalni.broj)}</span>`;
    if (f.nalog) return '<span class="fak-oznaka is-ceka">Čeka kasu</span>';
    if (jePredracun(f)) return '<span class="fak-oznaka">Predračun</span>';
    return '<span class="fak-oznaka">Nije</span>';
  }

  function crtajRedove() {
    const lista = filtrirane();
    // Reklamirana faktura je poništena, pa ne ulazi u zbir.
    const zbir = r2(lista.reduce((a, f) => a + (f.reklamirani ? 0 : f.iznos || 0), 0));
    const rek = lista.some((f) => f.reklamirani);
    V.querySelector('[data-sazetak]').textContent = `${cijeli(lista.length)} ${rijecFaktura(lista.length)}, ukupno ${km(zbir)} KM${rek ? ' (bez reklamiranih)' : ''}`;
    dnoTraka.innerHTML = [
      ['Faktura', cijeli(lista.length)],
      ['Fiskalizovanih', cijeli(lista.filter((f) => f.fiskalni).length)],
      [`Ukupno${rek ? '<span class="zb-duze"> bez reklamiranih</span>' : ''}`, `${km(zbir)} KM`],
    ].map(([n, v]) => `<div class="zb"><small>${n}</small><b>${v}</b></div>`).join('');
    dnoSjene();
    const box = V.querySelector('[data-lista]');
    if (!lista.length) {
      box.innerHTML = `<p class="prazno">${S.fakture.length ? 'Nema faktura za ovaj izbor.' : 'Još nema faktura. Napravite prvu dugmetom Nova faktura.'}</p>`;
      return;
    }
    box.innerHTML = `
      <table class="table fak-tabela fak-spisak">
        <thead><tr><th class="fak-k-broj">Broj</th><th class="fak-k-dat">Datum</th><th class="fak-k-kupac">Kupac</th><th class="fak-k-pl">Plaćanje</th><th class="fak-k-fis">Fiskalni</th><th class="num">Iznos</th><th class="fak-k-dok" aria-label="Dokument i ispravka"></th></tr></thead>
        <tbody>${lista.map((f) => `<tr tabindex="0" data-id="${h(f.id)}"${f.reklamirani ? ' class="is-rek"' : ''}><td class="fak-k-broj"><b>${h(oznaka(f))}</b><small class="fak-mob-dat">${prikaziDatum(f.datum)}</small></td><td class="fak-k-dat">${prikaziDatum(f.datum)}</td><td class="fak-k-kupac">${h(f.kupac?.naziv) || '<span class="sivo">bez kupca</span>'}</td><td class="fak-k-pl">${h(f.placanje)}</td><td class="fak-k-fis">${stanjeFakture(f)}</td><td class="num">${km(f.iznos)}</td><td class="fak-k-dok"><div><button class="dok-btn" type="button" data-dok title="Pogledaj dokument" aria-label="Pogledaj dokument ${h(oznaka(f))}"></button><button class="dok-btn is-olovka" type="button" data-ispravi title="Ispravi fakturu" aria-label="Ispravi fakturu ${h(oznaka(f))}"></button></div></td></tr>`).join('')}</tbody>
      </table>`;
    box.querySelectorAll('tr[data-id]').forEach((tr) => {
      const faktura = () => S.fakture.find((f) => f.id === tr.dataset.id);
      tr.addEventListener('click', (e) => {
        if (e.target.closest('[data-dok]')) pogledajDokument(faktura());
        else if (e.target.closest('[data-ispravi]')) ispraviFakturu(faktura());
        else if (!e.target.closest('.fak-k-dok')) otvoriFakturu(faktura()); // promašaj pored dugmeta ne otvara ništa
      });
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === tr) otvoriFakturu(faktura()); });
    });
  }

  /* ---------- Dokument (lupa u listi, kao u Accessu) ---------- */

  // Isti listovi koji idu na štampač, samo za gledanje: ništa se ne sprema i ne mijenja.
  function pogledajDokument(f) {
    if (!f) return;
    const d = ocisti(f);
    if (!d.stavke?.length) d.stavke = [praznaStavka()];
    dok.innerHTML = `
      <div class="dok-glava">
        <div class="dok-ime"><h2>${jePredracun(d) ? 'Predračun' : 'Faktura'} ${h(oznaka(d))}</h2><p>${d.reklamirani ? stanjeFakture(d) : ''}${h(d.kupac?.naziv) || 'bez kupca'}</p></div>
        <button class="icon-btn dok-zum" type="button" data-dok-zum aria-pressed="false" hidden></button>
        <button class="btn btn-orange" type="button" data-dok-stampa>Štampaj</button>
        <button class="icon-btn icon-btn-x" type="button" data-dok-x aria-label="Zatvori" title="Zatvori">×</button>
      </div>
      <div class="dok-okvir" tabindex="0" role="document" data-dok-okvir><div class="dok-mjesto"><div class="dok-listovi">${listoviFakture(d, P())}</div></div></div>`;
    dok.showModal();
    const okvir = dok.querySelector('[data-dok-okvir]');
    const mjesto = okvir.firstElementChild;
    const listovi = mjesto.firstElementChild;
    const zum = dok.querySelector('[data-dok-zum]');
    let uvecano = false;
    // Na uskom ekranu cijeli list stane po širini, a dodir ga uveća na pravu veličinu i nazad.
    const razmjer = () => {
      const s = getComputedStyle(okvir);
      const stane = Math.min(1, (okvir.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) / listovi.offsetWidth);
      const r = uvecano ? 1 : stane;
      zum.hidden = stane >= 0.95;
      zum.setAttribute('aria-pressed', String(uvecano));
      zum.setAttribute('aria-label', uvecano ? 'Umanji' : 'Uvećaj');
      okvir.classList.toggle('is-zum', !zum.hidden);
      okvir.classList.toggle('is-uvecan', uvecano && !zum.hidden);
      listovi.style.transform = r === 1 ? '' : `scale(${r})`;
      mjesto.style.width = `${listovi.offsetWidth * r}px`;
      mjesto.style.height = `${listovi.offsetHeight * r}px`;
    };
    const uvecaj = (x, y) => {
      if (zum.hidden) return;
      const prije = mjesto.getBoundingClientRect();
      const [dx, dy] = [(x - prije.left) / prije.width, (y - prije.top) / prije.height];
      uvecano = !uvecano;
      razmjer();
      const sad = mjesto.getBoundingClientRect(); // mjesto koje je dodirnuto ostaje pod prstom
      okvir.scrollBy({ left: sad.left + dx * sad.width - x, top: sad.top + dy * sad.height - y, behavior: 'instant' });
    };
    const stampa = () => stampaj(d, P());
    const mjera = new ResizeObserver(razmjer);
    mjera.observe(okvir);
    razmjer();
    mjesto.addEventListener('click', (e) => { if (String(getSelection())) return; uvecaj(e.clientX, e.clientY); });
    zum.addEventListener('click', () => { const b = okvir.getBoundingClientRect(); uvecaj(b.left + b.width / 2, b.top + 40); });
    dok.querySelector('[data-dok-stampa]').addEventListener('click', stampa);
    dok.querySelector('[data-dok-x]').addEventListener('click', () => dok.close());
    dok.onclick = (e) => { if (e.target === dok) dok.close(); }; // klik pored dokumenta
    dok.onkeydown = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); stampa(); } };
    dok.onclose = () => { mjera.disconnect(); dok.innerHTML = ''; };
    okvir.focus({ preventScroll: true }); // strelice i Page Down odmah skrolaju dokument
  }

  /* ---------- Faktura ---------- */

  function sljedeciBroj(godina) {
    const max = S.fakture.filter((f) => Number(f.godina) === Number(godina)).reduce((m, f) => Math.max(m, Number(f.broj) || 0), 0);
    return Math.max(max + 1, Number(P().prviBroj?.[godina]) || 1);
  }

  function novaFakturaOtvori(osnova) {
    const g = new Date().getFullYear();
    const f = novaFaktura(sljedeciBroj(g), g, P());
    if (osnova) Object.assign(f, ocisti({ kupacId: osnova.kupacId, kupac: S.kupci[osnova.kupacId] || osnova.kupac, stavke: osnova.stavke, placanje: osnova.placanje, napomena: osnova.napomena }));
    S.f = f;
    S.fDirana = !!osnova;
    S.fNova = !osnova; // kopija se sprema odmah, prazna nova tek kad se nešto upiše
    S.fMjesec = null;
    S.fKupac = null;
    S.ispravka = false;
    S.pogled = 'faktura';
    crtaj();
    window.scrollTo(0, 0);
    if (osnova) spremiOdmah();
  }

  function otvoriFakturu(f, ispravka = false) {
    if (!f) return;
    S.f = ocisti(f);
    S.ispravka = ispravka;
    S.fKupac = JSON.stringify(S.f.kupac);
    // Iznos prije prve ispravke je iznos na fiskalnom računu; upiše se tek ako se nešto promijeni.
    if (ispravka && S.f.fiskalni) S.f.ispravka ||= { iznos: ukupno(S.f.stavke || []), od: sada() };
    S.fDirana = false; // samo pregledana faktura se ne sprema ponovo i ne mijenja spisak kupaca
    S.fNova = false;
    S.fMjesec = mjesecOd(f.datum);
    if (!S.f.stavke?.length) S.f.stavke = [praznaStavka()];
    S.pogled = 'faktura';
    crtaj();
    window.scrollTo(0, 0);
  }

  // Olovka u listi, kao "Ispravak fakture" u Accessu: pita, pa otključa i fakturu koja već ima fiskalni broj.
  async function ispraviFakturu(f) {
    if (!f) return;
    if (!zakljucana(f) || f.nalog) { otvoriFakturu(f); return; } // otključana se odmah otvara, a dok se čeka kasa ispravke nema
    const tekst = f.fiskalni ? ` Fiskalni račun br. ${f.fiskalni.broj} je već odštampan i ne mijenja se.` : '';
    if (await potvrdi('Ispravak fakture', `Ispravak ${jePredracun(f) ? 'predračuna' : 'fakture'} broj ${oznaka(f)}?${tekst}`, 'Ispravi')) otvoriFakturu(f, true);
  }

  // Fiskalizovana faktura kojoj je ispravkom promijenjen iznos više nije ista kao račun iz kase.
  const drugiIznos = (f) => !!(f.fiskalni && f.ispravka && ukupno(f.stavke) !== f.ispravka.iznos);

  const zakljucana = (f) => !!(f.fiskalni || f.reklamirani || f.nalog || jePredracun(f));

  function crtajFakturu() {
    const f = S.f;
    const p = P();
    V.innerHTML = `
      <div class="fak-forma">
        <div class="fak-head">
          <div class="fak-naslov">
            <button class="tekst-btn fak-nazad" type="button" data-nazad>← Sve fakture</button>
            <h1>${jePredracun(f) ? 'Predračun' : 'Faktura'} <span data-oznaka></span></h1>
          </div>
          <p class="fak-stanje" data-stanje></p>
        </div>
        <p class="fak-ispravka" data-ispravka hidden>Faktura je otključana za ispravku. Izmjene se spremaju same, a kad izađete, opet se zaključa.</p>
        <fieldset class="fak-fs" data-uredi>
          <div class="fak-mreza">
            <section class="card fak-osnovno">
              <h2>Faktura</h2>
              <div class="field"><label for="f-broj">Broj</label><div class="fak-broj"><input class="input" id="f-broj" inputmode="numeric" autocomplete="off" data-broj><span data-godina-tekst></span></div><p class="field-greska" data-broj-greska></p></div>
              <div class="field"><label for="f-datum">Datum</label><input class="input" id="f-datum" placeholder="dd.mm.gg" autocomplete="off" data-dat="datum"></div>
              <div class="field"><label for="f-isp">Datum isporuke</label><input class="input" id="f-isp" placeholder="dd.mm.gg" autocomplete="off" data-dat="datumIsp"></div>
              <div class="field"><label for="f-pl">Plaćanje</label><select class="input" id="f-pl" data-placanje>${PLACANJE.map((x) => `<option${f.placanje === x ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
            </section>
            <section class="card fak-kupac">
              <div class="card-glava"><h2>Kupac</h2><button class="tekst-btn" type="button" data-kupac-novi>Očisti</button></div>
              <div class="fak-kupac-polja">
                ${KUPAC_POLJA.map(([k, n]) => `<div class="field fk-${k}"><label for="fk-${k}">${n}</label><input class="input" id="fk-${k}" autocomplete="off" data-k="${k}"${k === 'idBroj' ? ' inputmode="numeric" maxlength="13"' : ''}${k === 'postanskiBroj' ? ' inputmode="numeric" maxlength="5"' : ''}></div>`).join('')}
              </div>
              <p class="sub" data-kupac-uputa></p>
            </section>
          </div>
          <section class="card fak-stavke">
            <h2>Stavke</h2>
            <div class="st" role="table" aria-label="Stavke fakture">
              <div class="st-glava" role="row"><span>R.br.</span><span>Opis</span><span>J.m.</span><span class="n">Količina</span><span class="n">Cijena</span><span class="n">Iznos</span><span class="n">Rabat %</span><span class="n">Ukupno</span><span></span></div>
              <div data-st></div>
            </div>
            <div class="st-dno">
              <button class="btn btn-ghost" type="button" data-dodaj><span class="plus" aria-hidden="true"></span>Dodaj stavku</button>
              <div class="st-ukupno"><span>Ukupno</span><b data-ukupno></b></div>
            </div>
            <p class="field-greska st-greska" data-iznos-greska></p>
          </section>
          <section class="card fak-napomena">
            <div class="card-glava"><h2><label for="f-nap">Napomena</label></h2>
              <select class="input fak-tekstovi" aria-label="Ubaci tekst u napomenu" data-tekstovi${p.tekstovi?.length ? '' : ' hidden'}>
                <option value="">Tekstovi…</option>${(p.tekstovi || []).map((t, i) => `<option value="${i}">${h(t)}</option>`).join('')}
              </select>
            </div>
            <textarea class="input" id="f-nap" rows="3" data-napomena></textarea>
            ${p.pdvTekst ? `<p class="sub">Na fakturi piše i: ${h(p.pdvTekst)}</p>` : ''}
          </section>
        </fieldset>
        <div class="fak-akcije" data-akcije></div>
      </div>`;

    V.querySelector('[data-nazad]').addEventListener('click', () => idi('lista'));
    const broj = V.querySelector('[data-broj]');
    broj.value = f.broj ?? '';
    broj.addEventListener('input', () => {
      const n = Number(broj.value.replace(/\D/g, ''));
      broj.value = broj.value.replace(/\D/g, '');
      f.broj = n || null;
      provjeriBroj();
      promjena();
    });
    V.querySelectorAll('[data-dat]').forEach((inp) => vezatiDatum(inp, () => f[inp.dataset.dat], (v) => {
      if (!v && inp.dataset.dat === 'datum') return; // datum fakture je obavezan
      f[inp.dataset.dat] = v;
      if (inp.dataset.dat === 'datum' && v) f.godina = Number(v.slice(0, 4));
      osvjeziGlavu();
      provjeriBroj();
      promjena();
    }));
    V.querySelector('[data-placanje]').addEventListener('change', (e) => { f.placanje = e.target.value; promjena(); });

    // Kupac
    V.querySelectorAll('[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      inp.value = f.kupac?.[k] ?? '';
      inp.addEventListener('input', () => {
        f.kupac[k] = inp.value;
        if (k === 'naziv') ponudiKupce(inp);
        uputaKupca();
        promjena();
      });
      if (k === 'naziv') {
        strelicaPolja(inp, { otvoreno: () => combo.input === inp, otvori: () => ponudiKupce(inp, true), zatvori: () => combo.zatvori() });
        inp.addEventListener('focus', () => { if (!fokusBezListe()) ponudiKupce(inp); });
        inp.addEventListener('click', () => { if (combo.input !== inp) ponudiKupce(inp); });
        inp.addEventListener('keydown', (e) => { if (combo.input === inp) combo.tipka(e); });
        inp.addEventListener('blur', () => combo.zatvori());
      }
    });
    V.querySelector('[data-kupac-novi]').addEventListener('click', () => {
      f.kupacId = null;
      f.kupac = prazanKupac();
      V.querySelectorAll('[data-k]').forEach((x) => { x.value = f.kupac[x.dataset.k]; });
      uputaKupca();
      promjena();
      V.querySelector('[data-k="naziv"]').focus();
    });

    // Stavke i napomena
    V.querySelector('[data-dodaj]').addEventListener('click', () => {
      f.stavke.push(praznaStavka());
      crtajStavke();
      V.querySelector('[data-st] .st-red:last-child [data-s="opis"]').focus();
    });
    const nap = V.querySelector('[data-napomena]');
    nap.value = f.napomena || '';
    rastegni(nap);
    nap.addEventListener('input', () => { f.napomena = nap.value; promjena(); });
    V.querySelector('[data-tekstovi]').addEventListener('change', (e) => {
      const t = P().tekstovi?.[Number(e.target.value)];
      e.target.value = '';
      if (!t) return;
      f.napomena = f.napomena ? `${f.napomena.replace(/\s+$/, '')}\n${t}` : t;
      nap.value = f.napomena;
      rastegni(nap);
      promjena();
    });

    crtajStavke();
    uputaKupca();
    provjeriBroj();
    osvjeziGlavu();
    if (S.fNova) setTimeout(() => V.querySelector('[data-k="naziv"]')?.focus(), 0);
  }

  function osvjeziGlavu() {
    const f = S.f;
    V.querySelector('[data-oznaka]').textContent = oznaka(f);
    V.querySelector('[data-godina-tekst]').textContent = `/ ${f.godina}`;
    V.querySelector('[data-dat="datum"]').value = prikaziDatum(f.datum);
    V.querySelector('[data-dat="datumIsp"]').value = prikaziDatum(f.datumIsp);
    const st = V.querySelector('[data-stanje]');
    st.className = 'fak-stanje';
    if (f.reklamirani) { st.classList.add('is-rek'); st.textContent = `Fiskalni račun ${f.fiskalni?.broj ?? ''} je reklamiran${f.reklamirani.broj ? ` (reklamirani račun br. ${f.reklamirani.broj})` : ''}`; } else if (f.fiskalni) { st.classList.add('is-fis'); st.textContent = `Fiskalni račun br. ${f.fiskalni.broj}${f.fiskalni.datum ? `, ${f.fiskalni.datum}` : ''}${f.fiskalni.vrijeme ? ` u ${f.fiskalni.vrijeme}` : ''}`; } else if (f.nalog) { st.classList.add('is-ceka'); st.textContent = 'Račun je poslan na kasu, odgovor nije stigao'; } else st.textContent = jePredracun(f) ? 'Predračun, ne ide na kasu' : 'Nije fiskalizovana';
    const otkljucana = S.ispravka && !f.nalog;
    V.querySelector('[data-uredi]').disabled = zakljucana(f) && !otkljucana;
    V.querySelector('[data-ispravka]').hidden = !otkljucana;
    crtajAkcije();
  }

  function provjeriBroj() {
    const f = S.f;
    const isti = f.broj && S.fakture.some((x) => x.id !== f.id && !jePredracun(x) && !jePredracun(f) && Number(x.godina) === Number(f.godina) && Number(x.broj) === Number(f.broj));
    const g = V.querySelector('[data-broj-greska]');
    g.textContent = !f.broj ? 'Upišite broj fakture.' : isti ? `Faktura ${oznaka(f)} već postoji.` : '';
    V.querySelector('[data-broj]').classList.toggle('is-error', !!g.textContent);
    V.querySelector('[data-oznaka]').textContent = oznaka(f);
    return !g.textContent;
  }

  function uputaKupca() {
    const k = S.f.kupac || {};
    const el2 = V.querySelector('[data-kupac-uputa]');
    const id = String(k.idBroj || '').trim();
    el2.classList.toggle('is-warn', !!(k.naziv && id && !/^\d{13}$/.test(id)));
    el2.textContent = !k.naziv ? 'Upišite naziv ili izaberite kupca sa spiska. Za fizička lica kupac nije obavezan.'
      : !id ? 'Bez ID broja fiskalni račun ide bez kupca.'
        : !/^\d{13}$/.test(id) ? `ID broj ima ${id.length} znakova, a treba 13 cifara. Bez ispravnog ID broja fiskalni račun ide bez kupca.`
          : saSpiska(S.f) ? 'Kupac sa spiska. Izmjene adrese i brojeva se spremaju i u spisak kupaca.' : 'Novi kupac: spremit će se u spisak kupaca.';
  }

  // sve = cijeli spisak (klik na strelicu), inače oni koji odgovaraju upisanom.
  function ponudiKupce(inp, sve = false) {
    const q = sve ? '' : mala(inp.value);
    const lista = Object.entries(S.kupci)
      .filter(([, k]) => !q || mala(k.naziv).includes(q) || String(k.idBroj || '').includes(q))
      .sort(([, a], [, b]) => mala(a.naziv).localeCompare(mala(b.naziv), 'bs'))
      .map(([id, k]) => ({ id, tekst: k.naziv, opis: [k.mjesto, k.idBroj].filter(Boolean).join(', ') }));
    if (lista.length === 1 && mala(lista[0].tekst) === q && S.f.kupacId === lista[0].id) { combo.zatvori(); return; }
    combo.prikazi(inp, lista, (s) => {
      S.f.kupacId = s.id;
      S.f.kupac = { ...prazanKupac(), ...S.kupci[s.id] };
      V.querySelectorAll('[data-k]').forEach((x) => { x.value = S.f.kupac[x.dataset.k] ?? ''; });
      uputaKupca();
      promjena();
    });
  }

  function crtajStavke() {
    const f = S.f;
    const box = V.querySelector('[data-st]');
    box.innerHTML = f.stavke.map((s, i) => `
      <div class="st-red" role="row" data-i="${i}">
        <span class="st-rb">${i + 1}.</span>
        <label class="st-p st-opis"><span>Opis, stavka ${i + 1}</span><input class="input" autocomplete="off" data-s="opis" value="${h(s.opis)}"></label>
        <label class="st-p st-jm"><span>J.m.</span><input class="input" autocomplete="off" data-s="jm" value="${h(s.jm)}"></label>
        <label class="st-p st-kol"><span>Količina</span><input class="input num" inputmode="decimal" autocomplete="off" data-s="kol" value="${unosBroja(s.kol)}"></label>
        <label class="st-p st-cij"><span>Cijena</span><input class="input num" inputmode="decimal" autocomplete="off" data-s="cijena" value="${unosBroja(s.cijena, 2)}"></label>
        <output class="st-izn" data-o="iznos"></output>
        <label class="st-p st-rab"><span>Rabat %</span><input class="input num" inputmode="decimal" autocomplete="off" data-s="rabat" value="${s.rabat ? unosBroja(s.rabat) : ''}"></label>
        <output class="st-uk" data-o="ukupno"></output>
        <button class="icon-btn icon-btn-x st-x" type="button" aria-label="Obriši stavku ${i + 1}" data-x>×</button>
      </div>`).join('');
    box.querySelectorAll('.st-red').forEach((red) => {
      const i = Number(red.dataset.i);
      red.querySelectorAll('[data-s]').forEach((inp) => {
        const k = inp.dataset.s;
        inp.addEventListener('input', () => {
          const s = f.stavke[i];
          if (k === 'opis' || k === 'jm') {
            s[k] = inp.value;
            if (k === 'opis') { s.artikalId = null; s.sifra = null; ponudiArtikle(inp, i); }
          } else {
            const p = unesiBroj(inp.value);
            inp.classList.toggle('is-error', !!p.greska || (p.vrijednost !== null && p.vrijednost < 0));
            s[k] = p.greska ? s[k] : (p.vrijednost ?? (k === 'rabat' ? 0 : null));
          }
          osvjeziStavku(red, s);
          promjena();
        });
        if (k === 'opis') {
          strelicaPolja(inp, { otvoreno: () => combo.input === inp, otvori: () => ponudiArtikle(inp, i, true), zatvori: () => combo.zatvori() });
          inp.addEventListener('focus', () => { if (!fokusBezListe()) ponudiArtikle(inp, i); });
          inp.addEventListener('click', () => { if (combo.input !== inp) ponudiArtikle(inp, i); });
          inp.addEventListener('blur', () => combo.zatvori());
        }
        if (k === 'kol' || k === 'cijena' || k === 'rabat') {
          inp.addEventListener('blur', () => {
            const s = f.stavke[i];
            if (!inp.classList.contains('is-error')) inp.value = k === 'rabat' ? (s.rabat ? unosBroja(s.rabat) : '') : unosBroja(s[k], k === 'cijena' ? 2 : 0);
          });
        }
        inp.addEventListener('keydown', (e) => {
          if (combo.input === inp && combo.tipka(e)) return;
          // Enter u zadnjem polju zadnje stavke dodaje novu stavku, kao u Accessu.
          if (e.key === 'Enter' && k === 'rabat' && i === f.stavke.length - 1) { e.preventDefault(); V.querySelector('[data-dodaj]').click(); }
        });
      });
      red.querySelector('[data-x]').addEventListener('click', () => {
        f.stavke.splice(i, 1);
        if (!f.stavke.length) f.stavke.push(praznaStavka());
        crtajStavke();
        promjena();
      });
      osvjeziStavku(red, f.stavke[i]);
    });
    osvjeziUkupno();
  }

  function osvjeziStavku(red, s) {
    const o = obracun(s);
    red.querySelector('[data-o="iznos"]').textContent = s.cijena || s.kol ? km(o.iznos) : '';
    red.querySelector('[data-o="ukupno"]').textContent = s.cijena || s.kol ? km(o.ukupno) : '';
    osvjeziUkupno();
  }
  function osvjeziUkupno() {
    const f = S.f;
    V.querySelector('[data-ukupno]').textContent = `${km(ukupno(f.stavke))} KM`;
    const g = V.querySelector('[data-iznos-greska]');
    g.textContent = drugiIznos(f) ? `Fiskalni račun br. ${f.fiskalni.broj} je izdat za ${km(f.ispravka.iznos)} KM. Za drugi iznos treba reklamirani račun i nova faktura.` : '';
  }

  function ponudiArtikle(inp, i, sve = false) {
    const q = sve ? '' : mala(inp.value);
    const lista = Object.entries(S.artikli)
      .filter(([, a]) => !q || mala(a.naziv).includes(q) || String(a.sifra).startsWith(q))
      .sort(([, a], [, b]) => mala(a.naziv).localeCompare(mala(b.naziv), 'bs'))
      .map(([id, a]) => ({ id, tekst: a.naziv, opis: `${a.jm ? `${a.jm}, ` : ''}${km(a.cijena)} KM` }));
    if (lista.length === 1 && mala(lista[0].tekst) === q) { combo.zatvori(); return; }
    combo.prikazi(inp, lista, (x) => {
      const a = S.artikli[x.id];
      const s = S.f.stavke[i];
      Object.assign(s, { artikalId: x.id, sifra: a.sifra, opis: a.naziv, jm: a.jm || '', cijena: a.cijena ?? s.cijena });
      if (!s.kol) s.kol = 1;
      const red = V.querySelector(`.st-red[data-i="${i}"]`);
      red.querySelector('[data-s="opis"]').value = s.opis;
      red.querySelector('[data-s="jm"]').value = s.jm;
      red.querySelector('[data-s="kol"]').value = unosBroja(s.kol);
      red.querySelector('[data-s="cijena"]').value = unosBroja(s.cijena, 2);
      osvjeziStavku(red, s);
      promjena();
      red.querySelector('[data-s="kol"]').select();
    });
  }

  function crtajAkcije() {
    const f = S.f;
    const box = V.querySelector('[data-akcije]');
    const dugmad = [];
    if (f.nalog) {
      dugmad.push(['provjeri', 'Provjeri odgovor kase', 'btn']);
      dugmad.push(['rucno', 'Upiši broj fiskalnog računa', 'btn btn-ghost']);
      dugmad.push(['ponisti', 'Račun nije odštampan', 'btn btn-ghost']);
    } else if (f.fiskalni && !f.reklamirani) {
      dugmad.push(['duplikat', 'Duplikat fiskalnog računa', 'btn btn-ghost']);
      dugmad.push(['reklamirani', 'Reklamirani račun', 'btn btn-ghost']);
    } else if (!f.fiskalni && !jePredracun(f)) {
      dugmad.push(['fiskalni', 'Fiskalni račun', 'btn']);
    }
    box.innerHTML = `
      <button class="btn btn-orange" type="button" data-a="stampa">Štampaj ${jePredracun(f) ? 'predračun' : 'fakturu'}</button>
      ${dugmad.map(([a, n, c]) => `<button class="${c}" type="button" data-a="${a}">${n}</button>`).join('')}
      <span class="fak-akcije-desno">
        <button class="btn btn-ghost" type="button" data-a="kopiraj">Kopiraj</button>
        ${!zakljucana(f) ? '<button class="tekst-btn" type="button" data-a="rucno">Već fiskalizovana?</button><button class="tekst-btn tekst-btn-crveno" type="button" data-a="obrisi">Obriši</button>' : ''}
      </span>`;
    box.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => AKCIJE[b.dataset.a](b)));
  }

  const AKCIJE = {
    stampa: async () => {
      if (S.fDirana) { if (!(await spremiOdmah())) return; await spremiKupca(S.f).catch(console.error); } // samo pregledana se ne sprema ponovo
      stampaj(S.f, P());
    },
    kopiraj: async () => { if (!(await zatvoriFakturu())) return; novaFakturaOtvori(S.zadnja); status('Kopija fakture je napravljena'); },
    obrisi: async () => {
      const f = S.f;
      if (!(await potvrdi('Brisanje fakture', `Obrisati fakturu ${oznaka(f)}${f.kupac?.naziv ? ` (${f.kupac.naziv})` : ''}? Ovo se ne može vratiti.`, 'Obriši'))) return;
      clearTimeout(S.timer); S.timer = 0;
      if (!S.fNova) {
        try { await pozadina.obrisiFakturu({ id: f.id, mjesec: S.fMjesec || mjesecOd(f.datum) }); } catch (e) { console.error(e); status('Brisanje nije uspjelo', true); return; }
      }
      S.fakture = S.fakture.filter((x) => x.id !== f.id);
      S.f = null;
      S.pogled = 'lista';
      crtaj();
      status('Faktura je obrisana');
    },
    fiskalni: (b) => izdajRacun(b, false),
    reklamirani: (b) => izdajRacun(b, true),
    duplikat: async (b) => {
      const f = S.f;
      await nalog(b, { opis: `Duplikat fiskalnog računa ${f.fiskalni.broj}`, vrsta: 'duplikat', podaci: { broj: f.fiskalni.broj } });
    },
    rucno: async () => {
      const f = S.f;
      const v = await obrazac({
        naslov: 'Broj fiskalnog računa',
        tekst: 'Upišite broj sa trake kase, ako je račun za ovu fakturu već odštampan.',
        polja: [['broj', 'Broj fiskalnog računa', '', { req: true, num: true }], ['datum', 'Datum (dd.mm.gggg.)', prikaziDatum(danasIso()).replace(/(\d\d)$/, '20$1.')], ['vrijeme', 'Vrijeme (npr. 13:20)', '']],
        potvrda: 'Spremi',
      });
      if (!v) return;
      f.fiskalni = { broj: v.broj.trim(), datum: v.datum.trim(), vrijeme: v.vrijeme.trim(), iznos: iznosKase(f.stavke), rucno: true };
      f.nalog = null;
      await spremiOdmah();
      osvjeziGlavu();
      dnevnik(`Faktura ${oznaka(f)}: fiskalni broj ${f.fiskalni.broj} upisan ručno`, 'ok');
    },
    ponisti: async () => {
      const f = S.f;
      if (!(await potvrdi('Račun nije odštampan', 'Potvrdite samo ako na traci kase nema ovog računa. Faktura se otključava i račun se može poslati ponovo.', 'Nije odštampan'))) return;
      dnevnik(`Faktura ${oznaka(f)}: ${f.nalog.reklamirani ? 'reklamirani' : 'fiskalni'} račun označen kao neodštampan`, 'info');
      f.nalog = null;
      await spremiOdmah();
      osvjeziGlavu();
    },
    provjeri: async (b) => {
      const f = S.f;
      b.disabled = true;
      try {
        await kasa.pripremi();
        const o = await kasa.provjeriOdgovor?.(f.nalog);
        if (!o) { await obavijest('Odgovor još nije stigao', 'Pogledajte traku na kasi. Ako je račun odštampan, upišite njegov broj. Ako nije, izaberite „Račun nije odštampan”.'); return; }
        primijeniOdgovor(f, o, !!f.nalog.reklamirani);
      } catch (e) {
        await obavijest('Provjera nije uspjela', e.message);
      } finally { b.disabled = false; }
    },
  };

  function primijeniOdgovor(f, o, reklamirani) {
    const zapis = { broj: o.polja.BrojFiskalnogRacuna || '', datum: o.polja.DatumFiskalnogRacuna || '', vrijeme: o.polja.VrijemeFiskalnogRacuna || '', iznos: Number(o.polja.IznosFiskalnogRacuna) || iznosKase(f.stavke) };
    if (reklamirani) f.reklamirani = zapis; else f.fiskalni = zapis;
    f.nalog = null;
    dnevnik(`Faktura ${oznaka(f)}: ${reklamirani ? 'reklamirani' : 'fiskalni'} račun${zapis.broj ? ` br. ${zapis.broj}` : ''}, ${km(zapis.iznos)} KM`, 'ok');
    spremiOdmah().then(() => { if (S.f?.id === f.id) osvjeziGlavu(); });
  }

  // Stavke bez šifre dobiju artikal (kasa traži šifru); novi artikli se spreme u spisak.
  async function sifreStavki(stavke) {
    const max = () => Object.values(S.artikli).reduce((m, a) => Math.max(m, Number(a.sifra) || 0), 1000);
    for (const s of stavke) {
      if (s.sifra && s.artikalId && S.artikli[s.artikalId]) continue;
      let par = Object.entries(S.artikli).find(([, a]) => mala(a.naziv) === mala(s.opis) && mala(a.jm) === mala(s.jm));
      if (!par) {
        const id = noviId();
        const a = { sifra: max() + 1, naziv: s.opis.trim(), jm: s.jm.trim(), cijena: s.cijena };
        await pozadina.spremiSifru('artikli', id, a);
        S.artikli[id] = a;
        par = [id, a];
      }
      s.artikalId = par[0];
      s.sifra = par[1].sifra;
    }
  }

  async function izdajRacun(b, reklamirani) {
    const f = S.f;
    const stavke = f.stavke.filter((s) => !praznaStavkaJe(s));
    if (reklamirani && drugiIznos(f)) { // kasa bi vratila iznos sa fakture, a ne onaj s računa
      await obavijest('Iznos nije isti kao na računu', `Fiskalni račun br. ${f.fiskalni.broj} je izdat za ${km(f.ispravka.iznos)} KM, a faktura je sada na ${km(ukupno(f.stavke))} KM. Olovkom u listi vratite stavke kakve su bile, pa onda napravite reklamirani račun.`);
      return;
    }
    try { await kasa.pripremi(); } catch (e) { await obavijest('Kasa nije spremna', e.message); return; }
    if (!reklamirani) {
      const lose = stavke.findIndex((s) => !String(s.opis || '').trim() || !(s.kol > 0) || !(s.cijena > 0));
      if (!stavke.length) { await obavijest('Nema stavki', 'Dodajte bar jednu stavku s količinom i cijenom.'); return; }
      if (lose >= 0) { await obavijest('Stavka nije potpuna', `Stavka ${f.stavke.indexOf(stavke[lose]) + 1} nema opis, količinu ili cijenu.`); return; }
      if (!provjeriBroj()) { await obavijest('Broj fakture', 'Ispravite broj fakture prije fiskalnog računa.'); return; }
    }
    const iznos = ukupno(stavke);
    const naKasi = iznosKase(stavke);
    const k = f.kupac || {};
    const fali = kasa.nacin() === 'access' ? faliKupcu(k) : '';
    if (fali) { await obavijest('Podaci o kupcu nisu potpuni', `Kasa uz ID broj kupca traži i adresu i mjesto. Dopišite: ${fali}.`); return; }
    const razlika = naKasi !== iznos ? ` Faktura je na ${km(iznos)} KM, ali kasa prima cijene samo s 2 decimale.` : '';
    const bezKupca = k.naziv && !ispravanKupac(k) ? ` Kupac „${k.naziv}” nema ispravan ID broj, pa račun ide bez kupca.` : '';
    const ok = reklamirani
      ? await potvrdi('Reklamirani račun', `Reklamirani račun poništava fiskalni račun br. ${f.fiskalni.broj} na ${km(f.fiskalni.iznos || naKasi)} KM (${f.placanje}).${f.placanje === 'Gotovina' ? ' Kasa tada vraća gotovinu, pa u njoj mora biti dovoljno novca.' : ''} Kasa ga odmah štampa i to se ne može vratiti.`, 'Štampaj reklamirani')
      : await potvrdi('Fiskalni račun', `Izdati fiskalni račun na ${km(naKasi)} KM, plaćanje ${f.placanje}?${razlika}${bezKupca} Kasa ga odmah štampa.`, 'Štampaj račun');
    if (!ok) return;
    try { await sifreStavki(stavke); await spremiKupca(f); } catch (e) { console.error(e); await obavijest('Artikli nisu spremljeni', 'Provjerite internet i pokušajte ponovo.'); return; }
    const p = P();
    const bz = noviBrojZahtjeva();
    const vrsta = reklamirani ? 'reklamirani' : 'racun';
    const podaci = {
      kupac: k, placanje: f.placanje, stopa: p.stopa,
      stavke: stavke.map((s) => ({ sifra: s.sifra, naziv: s.opis, jm: s.jm, cijena: s.cijena, kol: s.kol, rabat: s.rabat })),
      brojRacuna: reklamirani ? f.fiskalni.broj : '',
    };
    // Nalog se zapiše u fakturu prije slanja: ako se stranica zatvori usred štampe, vidi se da je račun možda izdat.
    f.stavke = stavke.length ? stavke : f.stavke;
    f.nalog = { reklamirani, brojZahtjeva: bz, komanda: KOMANDE[vrsta], nacin: kasa.nacin(), vrijeme: sada() };
    if (!(await spremiOdmah())) { f.nalog = null; return; }
    crtajStavke();
    osvjeziGlavu();
    b.disabled = true;
    status(reklamirani ? 'Šaljem reklamirani račun na kasu…' : 'Šaljem račun na kasu…');
    try {
      const o = await kasa.posalji(vrsta, podaci, bz);
      status(reklamirani ? 'Reklamirani račun je odštampan' : 'Fiskalni račun je odštampan');
      primijeniOdgovor(f, o, reklamirani);
    } catch (e) {
      status('');
      if (e instanceof NepoznatIshod) {
        dnevnik(`Faktura ${oznaka(f)}: ${e.message}`, 'greska');
        await spremiOdmah();
        osvjeziGlavu();
        await obavijest('Pogledajte traku na kasi', `${e.message} Ne šaljite račun ponovo dok ne provjerite traku. Ako je odštampan, upišite njegov broj; ako nije, izaberite „Račun nije odštampan”.`);
        return;
      }
      f.nalog = null;
      await spremiOdmah();
      osvjeziGlavu();
      dnevnik(`Faktura ${oznaka(f)}: ${e.message}`, 'greska');
      await obavijest(e instanceof GreskaKase ? 'Kasa nije izdala račun' : 'Račun nije poslan', `${e.message} Račun nije izdat.`);
    } finally { b.disabled = false; }
  }

  /* ---------- Spremanje fakture ---------- */

  function promjena() {
    S.fNova = false;
    S.fDirana = true;
    clearTimeout(S.timer);
    status('Spremam…');
    S.timer = setTimeout(() => { spremiOdmah(); }, 700);
  }

  // Vraća true kad je faktura spremljena (ili nije ni trebala biti).
  function spremiOdmah() {
    clearTimeout(S.timer);
    S.timer = 0;
    const f = S.f;
    if (!f || S.fNova) return Promise.resolve(true);
    S.fDirana = true;
    S.spremanje = S.spremanje.then(async () => {
      const zapis = ocisti({ ...f, stavke: f.stavke.filter((s) => !praznaStavkaJe(s)), iznos: ukupno(f.stavke), izmijenjeno: sada() });
      try {
        await pozadina.spremiFakturu(zapis, S.fMjesec);
        S.fMjesec = mjesecOd(zapis.datum);
        const i = S.fakture.findIndex((x) => x.id === zapis.id);
        if (i >= 0) S.fakture[i] = zapis; else S.fakture.push(zapis);
        S.zadnja = zapis;
        status('Spremljeno');
        return true;
      } catch (e) {
        console.error(e);
        status('Faktura nije spremljena, provjerite internet', true);
        return false;
      }
    });
    return S.spremanje;
  }

  // Pri izlasku iz fakture: spremi, a kupca upiši ili osvježi u spisku kupaca.
  async function zatvoriFakturu() {
    combo.zatvori();
    kalendar.zatvori();
    const f = S.f;
    if (!f) return true;
    S.zadnja = ocisti(f);
    if (S.fNova || (!S.fDirana && !S.timer)) { S.f = null; return true; }
    const ok = await spremiOdmah();
    try { await spremiKupca(f); } catch (e) { console.error(e); }
    S.zadnja = ocisti(f);
    S.f = null;
    return ok;
  }

  // Drugo ime je drugi kupac: tako kopija fakture s upisanim novim kupcem ne preimenuje starog (to se radi u tabu Kupci).
  const saSpiska = (f) => !!S.kupci[f.kupacId] && mala(S.kupci[f.kupacId].naziv) === mala(f.kupac?.naziv);

  async function spremiKupca(f) {
    if (f === S.f && S.fKupac === JSON.stringify(f.kupac)) return; // kupac nije diran: stara faktura ne vraća staru adresu u spisak
    const k = { ...prazanKupac(), ...f.kupac };
    for (const x of Object.keys(k)) k[x] = String(k[x] ?? '').trim();
    if (!k.naziv) return;
    let id = saSpiska(f) ? f.kupacId : Object.keys(S.kupci).find((x) => mala(S.kupci[x].naziv) === mala(k.naziv));
    const stari = id ? S.kupci[id] : null;
    if (!stari || KUPAC_POLJA.some(([x]) => String(stari[x] ?? '') !== k[x])) {
      id ||= noviId();
      await pozadina.spremiSifru('kupci', id, k);
      S.kupci[id] = k;
    }
    if (f === S.f) S.fKupac = JSON.stringify(f.kupac);
    if (f.kupacId !== id) { f.kupacId = id; if (S.f === f) await spremiOdmah(); }
  }

  /* ---------- Kupci ---------- */

  function crtajKupce() {
    const brojFaktura = {};
    for (const f of S.fakture) if (f.kupacId) brojFaktura[f.kupacId] = (brojFaktura[f.kupacId] || 0) + 1;
    const q = mala(S.kq);
    const lista = Object.entries(S.kupci).filter(([, k]) => !q || KUPAC_POLJA.some(([x]) => mala(k[x]).includes(q))).sort(([, a], [, b]) => mala(a.naziv).localeCompare(mala(b.naziv), 'bs'));
    V.innerHTML = `
      <div class="fak-head">
        <div><h1>Kupci</h1><p class="sub">${cijeli(Object.keys(S.kupci).length)} kupaca. Novi kupac se upiše i sam, iz fakture.</p></div>
        <button class="btn btn-orange" type="button" data-novi><span class="plus" aria-hidden="true"></span>Novi kupac</button>
      </div>
      <div class="fak-alat"><input class="input" type="search" placeholder="Traži kupca" aria-label="Traži kupca" data-q value="${h(S.kq)}"></div>
      <div class="panel fak-lista">${lista.length ? `
        <table class="table fak-tabela">
          <thead><tr><th>Naziv</th><th>ID broj</th><th class="fak-k-pl">Adresa</th><th>Mjesto</th><th class="num">Faktura</th></tr></thead>
          <tbody>${lista.map(([id, k]) => `<tr tabindex="0" data-id="${h(id)}"><td><b>${h(k.naziv)}</b></td><td>${h(k.idBroj)}</td><td class="fak-k-pl">${h(k.adresa)}</td><td>${h([k.postanskiBroj, k.mjesto].filter(Boolean).join(' '))}</td><td class="num">${brojFaktura[id] || ''}</td></tr>`).join('')}</tbody>
        </table>` : '<p class="prazno">Nema kupaca.</p>'}
      </div>`;
    const q2 = V.querySelector('[data-q]');
    q2.addEventListener('input', () => { S.kq = q2.value; crtajKupce(); const n = V.querySelector('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    V.querySelector('[data-novi]').addEventListener('click', () => urediKupca(null));
    V.querySelectorAll('tr[data-id]').forEach((tr) => {
      tr.addEventListener('click', () => urediKupca(tr.dataset.id));
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') urediKupca(tr.dataset.id); });
    });
  }

  async function urediKupca(id) {
    const k = id ? S.kupci[id] : prazanKupac();
    const v = await obrazac({
      naslov: id ? 'Kupac' : 'Novi kupac',
      tekst: 'Za fiskalni račun s kupcem treba ID broj od 13 cifara.',
      polja: KUPAC_POLJA.map(([x, n]) => [x, n, k[x] ?? '', { req: x === 'naziv' }]),
      obrisi: !!id,
      potvrda: 'Spremi',
    });
    if (!v) return;
    try {
      if (v === 'obrisi') {
        if (!(await potvrdi('Brisanje kupca', `Obrisati kupca ${k.naziv}? Fakture ostaju kakve jesu.`, 'Obriši'))) return;
        await pozadina.obrisiSifru('kupci', id);
        delete S.kupci[id];
      } else {
        const novi = { ...prazanKupac(), ...Object.fromEntries(Object.entries(v).map(([x, y]) => [x, y.trim()])) };
        const kid = id || noviId();
        await pozadina.spremiSifru('kupci', kid, novi);
        S.kupci[kid] = novi;
      }
      status('Spremljeno');
    } catch (e) { console.error(e); status('Nije spremljeno, provjerite internet', true); }
    crtajKupce();
  }

  /* ---------- Artikli ---------- */

  function crtajArtikle() {
    const q = mala(S.aq);
    const lista = Object.entries(S.artikli).filter(([, a]) => !q || mala(a.naziv).includes(q) || String(a.sifra).includes(q)).sort(([, a], [, b]) => mala(a.naziv).localeCompare(mala(b.naziv), 'bs'));
    V.innerHTML = `
      <div class="fak-head">
        <div><h1>Artikli</h1><p class="sub">Artikli se biraju u stavkama fakture. Šifra je ona pod kojom artikal ide na kasu.</p></div>
        <button class="btn btn-orange" type="button" data-novi><span class="plus" aria-hidden="true"></span>Novi artikal</button>
      </div>
      <div class="fak-alat"><input class="input" type="search" placeholder="Traži artikal" aria-label="Traži artikal" data-q value="${h(S.aq)}"></div>
      <div class="panel fak-lista">${lista.length ? `
        <table class="table fak-tabela">
          <thead><tr><th>Šifra</th><th>Naziv</th><th>J.m.</th><th class="num">Cijena</th></tr></thead>
          <tbody>${lista.map(([id, a]) => `<tr tabindex="0" data-id="${h(id)}"><td>${h(a.sifra)}</td><td><b>${h(a.naziv)}</b></td><td>${h(a.jm)}</td><td class="num">${km(a.cijena)}</td></tr>`).join('')}</tbody>
        </table>` : '<p class="prazno">Nema artikala. Dodajte ih ovdje ili ih upišite u stavke fakture.</p>'}
      </div>`;
    const q2 = V.querySelector('[data-q]');
    q2.addEventListener('input', () => { S.aq = q2.value; crtajArtikle(); const n = V.querySelector('[data-q]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    V.querySelector('[data-novi]').addEventListener('click', () => urediArtikal(null));
    V.querySelectorAll('tr[data-id]').forEach((tr) => {
      tr.addEventListener('click', () => urediArtikal(tr.dataset.id));
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') urediArtikal(tr.dataset.id); });
    });
  }

  async function urediArtikal(id) {
    const a = id ? S.artikli[id] : { naziv: '', jm: 'kom', cijena: null };
    const v = await obrazac({
      naslov: id ? `Artikal ${a.sifra}` : 'Novi artikal',
      tekst: id ? 'Ako se artikal već prodavao na kasi, promjenu naziva kasa sama upiše kao novi artikal.' : '',
      polja: [['naziv', 'Naziv', a.naziv, { req: true }], ['jm', 'Jedinica mjere', a.jm || ''], ['cijena', 'Cijena (KM)', unosBroja(a.cijena, 2), { num: true }]],
      obrisi: !!id,
      potvrda: 'Spremi',
    });
    if (!v) return;
    try {
      if (v === 'obrisi') {
        if (!(await potvrdi('Brisanje artikla', `Obrisati artikal ${a.naziv}? Fakture ostaju kakve jesu.`, 'Obriši'))) return;
        await pozadina.obrisiSifru('artikli', id);
        delete S.artikli[id];
      } else {
        const sifra = id ? a.sifra : Object.values(S.artikli).reduce((m, x) => Math.max(m, Number(x.sifra) || 0), 1000) + 1;
        const novi = { sifra, naziv: v.naziv.trim(), jm: v.jm.trim(), cijena: unesiBroj(v.cijena).vrijednost ?? 0 };
        const aid = id || noviId();
        await pozadina.spremiSifru('artikli', aid, novi);
        S.artikli[aid] = novi;
      }
      status('Spremljeno');
    } catch (e) { console.error(e); status('Nije spremljeno, provjerite internet', true); }
    crtajArtikle();
  }

  /* ---------- Kasa ---------- */

  function dnevnik(opis, ishod) {
    const d = citajLokalno(DNEVNIK_KLJUC, []);
    d.unshift({ v: sada(), opis, ishod });
    try { localStorage.setItem(DNEVNIK_KLJUC, JSON.stringify(d.slice(0, 40))); } catch { /* bez dnevnika */ }
    if (S.pogled === 'kasa') crtajDnevnik();
  }

  // Nalog kasi koji nije račun (izvještaji, gotovina, duplikat).
  async function nalog(b, { opis, vrsta, podaci = {}, pitanje }) {
    try { await kasa.pripremi(); } catch (e) { await obavijest('Kasa nije spremna', e.message); return false; }
    if (pitanje && !(await potvrdi(pitanje[0], pitanje[1], pitanje[2]))) return false;
    b.disabled = true;
    status(`${opis}…`);
    try {
      const o = await kasa.posalji(vrsta, podaci, noviBrojZahtjeva());
      status(`${opis}: urađeno`);
      dnevnik(opis, 'ok');
      if (o.upozorenje) { dnevnik(o.upozorenje, 'greska'); await obavijest('Pogledajte traku na kasi', o.upozorenje); }
      return true;
    } catch (e) {
      status('');
      dnevnik(`${opis}: ${e.message}`, 'greska');
      await obavijest(e instanceof NepoznatIshod ? 'Pogledajte traku na kasi' : 'Kasa nije uradila nalog', e instanceof NepoznatIshod ? `${e.message} Ne ponavljajte dok ne provjerite traku.` : e.message);
      return false;
    } finally { b.disabled = false; }
  }

  function crtajKasu() {
    const lok = kasaLokalno();
    const nacin = kasa.nacin();
    const d = new Date();
    const prosli = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const od = `${prosli.getFullYear()}-${pad(prosli.getMonth() + 1)}-01`;
    const doD = (() => { const z = new Date(d.getFullYear(), d.getMonth(), 0); return `${z.getFullYear()}-${pad(z.getMonth() + 1)}-${pad(z.getDate())}`; })();
    V.innerHTML = `
      <div class="fak-head"><div><h1>Kasa</h1><p class="sub">Tring FP1 C preko programa Tring Fiscal Server na računaru uz koji je kasa.</p></div></div>
      <div class="fak-kasa">
        <section class="card">
          <h2>Izvještaji i gotovina</h2>
          <div class="kasa-red">
            <div><b>Zaključi kasu</b><span>Dnevni izvještaj<span data-za="access"> i izvještaj po artiklima</span>. Nulira dnevni promet, radi se jednom, na kraju dana.</span></div>
            <button class="btn" type="button" data-k="dnevni">Zaključi kasu</button>
          </div>
          <div class="kasa-red">
            <div><b>Presjek stanja</b><span>Promet od zadnjeg zaključenja. Ništa ne nulira.</span></div>
            <button class="btn btn-ghost" type="button" data-k="presjek">Presjek stanja</button>
          </div>
          <div class="kasa-red">
            <div><b>Mjesečni izvještaj</b><span>Periodični izvještaj za izabrane datume.</span>
              <span class="kasa-od-do"><label>Od <input class="input" data-kd="od" value="${prikaziDatum(od)}" placeholder="dd.mm.gg" autocomplete="off"></label><label>Do <input class="input" data-kd="do" value="${prikaziDatum(doD)}" placeholder="dd.mm.gg" autocomplete="off"></label></span></div>
            <button class="btn btn-ghost" type="button" data-k="periodicni">Štampaj izvještaj</button>
          </div>
          <div class="kasa-red">
            <div><b>Unos gotovine</b><span>Polog u kasu (npr. sitniš na početku dana).</span>
              <span class="kasa-od-do"><label>Iznos <input class="input" data-kd="iznos" inputmode="decimal" placeholder="0,00" autocomplete="off"> KM</label></span></div>
            <button class="btn btn-ghost" type="button" data-k="unos">Unesi gotovinu</button>
          </div>
          <div class="kasa-red">
            <div><b>Duplikat računa</b><span>Ponovo štampa fiskalni račun s trake.</span>
              <span class="kasa-od-do"><label>Broj računa <input class="input" data-kd="dup" inputmode="numeric" autocomplete="off"></label><label class="kvacica" data-za="access"><input type="checkbox" data-kd="dup-rek"> Reklamirani račun</label></span></div>
            <button class="btn btn-ghost" type="button" data-k="duplikat">Štampaj duplikat</button>
          </div>
        </section>
        <section class="card">
          <h2>Veza s kasom</h2>
          <p class="sub">Radi samo na računaru uz koji je kasa, u Chromeu ili Edgeu. Tring Fiscal Server mora biti upaljen.</p>
          <div class="kasa-nacin" role="radiogroup" aria-label="Način veze">
            <label><input type="radio" name="kasa-nacin" value="access"${nacin === 'access' ? ' checked' : ''}> <span><b>Kao Access</b> Nalozi idu u folder C:\\tremol, isto kao iz Accessa. U Tring serveru se ništa ne mijenja, a Access i dalje može štampati.${folderPodrzan() ? '' : ' Ovaj preglednik to ne podržava: otvorite CRM u Chromeu ili Edgeu na računaru.'}</span></label>
            <label><input type="radio" name="kasa-nacin" value="direktno"${nacin === 'direktno' ? ' checked' : ''}> <span><b>Direktno na server</b> Tring server prima naloge na adresi ispod. U njegovim postavkama mora biti uključeno <i>KoristitiCORS</i>.</span></label>
            <label><input type="radio" name="kasa-nacin" value="folder"${nacin === 'folder' ? ' checked' : ''}${folderPodrzan() ? '' : ' disabled'}> <span><b>Tringov folder</b> Nalozi idu u folder koji Tring server skenira (C:\\Tring\\xml). Traži promjenu u Tring serveru, poslije koje Access više ne štampa.${folderPodrzan() ? '' : ' Ovaj preglednik to ne podržava.'}</span></label>
          </div>
          <div class="field" data-za="direktno"><label for="kasa-adresa">Adresa Tring servera</label><input class="input" id="kasa-adresa" data-adresa value="${h(lok.adresa || ZADANA_ADRESA)}" autocomplete="off"></div>
          <div class="field" data-za="access folder"><span class="kasa-folder"><span data-folder-ime></span><button class="btn btn-ghost" type="button" data-folder>Izaberi folder</button></span></div>
          <div class="btn-row"><button class="btn" type="button" data-provjeri>Provjeri vezu</button></div>
          <p class="sub" data-veza></p>
        </section>
        <section class="card fak-dnevnik"><h2>Zadnji nalozi na ovom računaru</h2><div data-dnevnik></div></section>
      </div>`;
    const prikaziNacin = () => {
      const n = kasa.nacin();
      V.querySelectorAll('[data-za]').forEach((x) => { x.hidden = !x.dataset.za.split(' ').includes(n); });
      kasa.folderIme().then((ime) => { const t = V.querySelector('[data-folder-ime]'); if (t) t.textContent = ime ? `Folder: ${ime}` : n === 'access' ? 'Izaberite folder C:\\tremol' : 'Folder nije izabran'; });
    };
    V.querySelectorAll('input[name="kasa-nacin"]').forEach((r) => r.addEventListener('change', () => {
      localStorage.setItem(KASA_KLJUC, JSON.stringify({ ...kasaLokalno(), nacin: r.value }));
      prikaziNacin();
      V.querySelector('[data-veza]').textContent = '';
    }));
    V.querySelector('[data-adresa]').addEventListener('change', (e) => {
      const a = e.target.value.trim().replace(/\/+$/, '') || ZADANA_ADRESA;
      e.target.value = a;
      localStorage.setItem(KASA_KLJUC, JSON.stringify({ ...kasaLokalno(), adresa: a }));
    });
    V.querySelector('[data-folder]').addEventListener('click', async () => {
      try {
        const fh = await izaberiFolder(kasa.nacin());
        kasa.postaviFolder(fh);
        V.querySelector('[data-folder-ime]').textContent = `Folder: ${fh.name}`;
      } catch (e) { if (e.name !== 'AbortError') obavijest('Folder nije izabran', e.message); }
    });
    V.querySelector('[data-provjeri]').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      const out = V.querySelector('[data-veza]');
      b.disabled = true;
      out.classList.remove('is-warn');
      out.textContent = 'Provjeravam…';
      try { out.textContent = await kasa.provjeri(); } catch (err) { out.classList.add('is-warn'); out.textContent = err.message; } finally { b.disabled = false; }
    });
    V.querySelectorAll('[data-kd="od"], [data-kd="do"]').forEach((inp) => {
      let v = unesiDatum(inp.value).vrijednost;
      vezatiDatum(inp, () => v, (x) => { v = x; });
    });
    V.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => kasaAkcija(b)));
    prikaziNacin();
    crtajDnevnik();
  }

  async function kasaAkcija(b) {
    const v = (k) => V.querySelector(`[data-kd="${k}"]`)?.value || '';
    const a = b.dataset.k;
    if (a === 'dnevni') {
      await nalog(b, { opis: 'Dnevni izvještaj (zaključenje kase)', vrsta: 'dnevni', pitanje: ['Zaključi kasu', 'Dnevni izvještaj nulira dnevni promet kase i radi se jednom, na kraju dana. Odštampati ga sada?', 'Zaključi kasu'] });
    } else if (a === 'presjek') {
      await nalog(b, { opis: 'Presjek stanja', vrsta: 'presjek' });
    } else if (a === 'periodicni') {
      const od = unesiDatum(v('od')).vrijednost;
      const doD = unesiDatum(v('do')).vrijednost;
      if (!od || !doD || od > doD) { await obavijest('Period', 'Upišite ispravne datume od i do.'); return; }
      await nalog(b, { opis: `Periodični izvještaj ${prikaziDatum(od)} – ${prikaziDatum(doD)}`, vrsta: 'periodicni', podaci: { od, do: doD } });
    } else if (a === 'unos') {
      const iznos = unesiBroj(v('iznos')).vrijednost;
      if (!(iznos > 0)) { await obavijest('Iznos', 'Upišite iznos gotovine.'); return; }
      if (await nalog(b, { opis: `Unos gotovine ${km(iznos)} KM`, vrsta: 'unosNovca', podaci: { iznos }, pitanje: ['Unos gotovine', `Unijeti ${km(iznos)} KM gotovine u kasu?`, 'Unesi'] })) V.querySelector('[data-kd="iznos"]').value = '';
    } else if (a === 'duplikat') {
      const n = v('dup').replace(/\D/g, '');
      if (!n) { await obavijest('Broj računa', 'Upišite broj fiskalnog računa.'); return; }
      const rek = kasa.nacin() === 'access' && V.querySelector('[data-kd="dup-rek"]').checked;
      await nalog(b, { opis: `Duplikat ${rek ? 'reklamiranog' : 'fiskalnog'} računa ${n}`, vrsta: 'duplikat', podaci: { broj: n, reklamirani: rek } });
    }
  }

  function crtajDnevnik() {
    const box = V.querySelector('[data-dnevnik]');
    if (!box) return;
    const d = citajLokalno(DNEVNIK_KLJUC, []);
    box.innerHTML = d.length ? `<ul class="kasa-dnevnik">${d.map((x) => {
      const t = new Date(x.v);
      return `<li class="is-${h(x.ishod)}"><time>${pad(t.getDate())}.${pad(t.getMonth() + 1)}. ${pad(t.getHours())}:${pad(t.getMinutes())}</time> ${h(x.opis)}</li>`;
    }).join('')}</ul>` : '<p class="sub">Još nema naloga.</p>';
  }

  /* ---------- Postavke ---------- */

  function crtajPostavke() {
    const p = P();
    const g = new Date().getFullYear();
    V.innerHTML = `
      <div class="fak-head"><div><h1>Postavke faktura</h1><p class="sub">Ono što je u Accessu bilo pod Config. Sprema se čim izađete iz polja.</p></div></div>
      <section class="card fak-postavke">
        <h2>Faktura</h2>
        <p class="sub">Štampana faktura je ista kao u Accessu. Logo, telefon, e-mail, adresa, banka i ID broj su dio obrasca, pa se ovdje ne upisuju.</p>
        <div class="field"><label for="p-dno">Podnožje (sitni red na dnu lista)</label><textarea class="input" id="p-dno" rows="1" data-p="podnozje">${h(p.podnozje)}</textarea></div>
        <div class="form-row">
          <div class="field"><label for="p-pdv">Tekst o PDV-u</label><input class="input" id="p-pdv" data-p="pdvTekst" value="${h(p.pdvTekst)}"></div>
          <div class="field"><label for="p-mj">Mjesto izdavanja</label><input class="input" id="p-mj" data-p="mjesto" value="${h(p.mjesto)}"></div>
          <div class="field"><label for="p-pl">Zadano plaćanje</label><select class="input" id="p-pl" data-p="placanje">${PLACANJE.map((x) => `<option${p.placanje === x ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
          <div class="field"><label for="p-prvi">Prvi broj fakture u CRM-u za ${g}.</label><input class="input" id="p-prvi" inputmode="numeric" data-prvi value="${h(p.prviBroj?.[g] ?? '')}" placeholder="npr. 330"><p class="sub">Da se nastavi numeracija iz Accessa.</p></div>
        </div>
        <div class="field"><label for="p-tek">Tekstovi za napomenu (jedan po redu)</label><textarea class="input" id="p-tek" rows="4" data-p="tekstovi">${h((p.tekstovi || []).join('\n'))}</textarea></div>
        <h3>Kasa</h3>
        <div class="field"><label for="p-stopa">Poreska oznaka na kasi</label><select class="input" id="p-stopa" data-p="stopa">
          ${[['A', 'A: obveznik nije u sistemu PDV-a (0%)'], ['E', 'E: PDV 17%'], ['K', 'K: oslobođeno PDV-a (0%)']].map(([x, n]) => `<option value="${x}"${p.stopa === x ? ' selected' : ''}>${n}</option>`).join('')}
        </select><p class="sub">Farma nije u PDV-u, pa je ispravno A. Mijenjati samo ako serviser kase kaže drugačije.</p></div>
      </section>`;
    V.querySelectorAll('[data-p]').forEach((inp) => inp.addEventListener('change', () => {
      const k = inp.dataset.p;
      const val = k === 'tekstovi' ? inp.value.split('\n').map((x) => x.trim()).filter(Boolean) : inp.value;
      spremiPostavke({ [k]: val });
    }));
    rastegniSve(V);
    V.querySelector('[data-prvi]').addEventListener('change', (e) => {
      const n = Number(e.target.value.replace(/\D/g, '')) || null;
      e.target.value = n ?? '';
      spremiPostavke({ prviBroj: { ...(S.postavke.prviBroj || {}), [g]: n } });
    });
  }

  async function spremiPostavke(izmjena) {
    S.postavke = { ...S.postavke, ...izmjena };
    try { await pozadina.spremiPostavkeFaktura(izmjena); status('Spremljeno'); } catch (e) { console.error(e); status('Postavke nisu spremljene', true); }
  }

  /* ---------- Pomoćno: datum, dijalozi ---------- */

  function vezatiDatum(input, dohvati, postavi) {
    const potvrdiDatum = () => {
      const p = unesiDatum(input.value);
      if (p.greska) { input.classList.add('is-error'); return; }
      input.classList.remove('is-error');
      if ((p.vrijednost || null) !== (dohvati() || null)) postavi(p.vrijednost);
      input.value = prikaziDatum(dohvati());
    };
    const otvoriKal = () => kalendar.otvori(input, unesiDatum(input.value).vrijednost || dohvati() || null, (v) => { kalendar.zatvori(); input.value = prikaziDatum(v); potvrdiDatum(); });
    strelicaPolja(input, { otvoreno: () => kalendar.polje === input, otvori: otvoriKal, zatvori: () => kalendar.zatvori() });
    input.addEventListener('focus', () => { if (!fokusBezListe()) otvoriKal(); });
    input.addEventListener('click', () => { if (kalendar.polje !== input) otvoriKal(); });
    input.addEventListener('input', () => { input.classList.remove('is-error'); const p = unesiDatum(input.value); if (p.vrijednost && kalendar.polje === input) kalendar.kal.postavi(p.vrijednost); });
    input.addEventListener('blur', () => { if (kalendar.polje === input) kalendar.zatvori(); potvrdiDatum(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); kalendar.zatvori(); potvrdiDatum(); } });
  }

  // Dijalog s poljima; vraća vrijednosti, 'obrisi' ili null.
  function obrazac({ naslov, tekst = '', polja, obrisi = false, potvrda = 'Spremi' }) {
    dlg.innerHTML = `
      <form method="dialog" class="fak-obrazac" novalidate>
        <h2>${h(naslov)}</h2>${tekst ? `<p>${h(tekst)}</p>` : ''}
        ${polja.map(([k, n, v, o = {}]) => `<div class="field"><label for="fd-${k}">${h(n)}</label><input class="input" id="fd-${k}" name="${k}" value="${h(v)}" autocomplete="off"${o.num ? ' inputmode="decimal"' : ''}${o.req ? ' required' : ''}></div>`).join('')}
        <p class="form-error" data-fd-greska></p>
        <div class="dialog-actions">
          ${obrisi ? '<button class="tekst-btn tekst-btn-crveno fak-obrisi" type="button" data-fd-obrisi>Obriši</button>' : ''}
          <button class="btn btn-ghost" type="button" data-fd-ne>Odustani</button>
          <button class="btn" type="submit">${h(potvrda)}</button>
        </div>
      </form>`;
    dlg.showModal();
    dlg.querySelector('input')?.focus();
    return new Promise((resolve) => {
      const kraj = (v) => { dlg.close(); resolve(v); };
      dlg.querySelector('[data-fd-ne]').onclick = () => kraj(null);
      dlg.querySelector('[data-fd-obrisi]')?.addEventListener('click', () => kraj('obrisi'));
      dlg.oncancel = (e) => { e.preventDefault(); kraj(null); };
      dlg.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const prazno = polja.find(([k, , , o = {}]) => o.req && !String(fd[k] || '').trim());
        if (prazno) { dlg.querySelector('[data-fd-greska]').textContent = `Upišite: ${prazno[1]}.`; dlg.querySelector(`[name="${prazno[0]}"]`).focus(); return; }
        const losBroj = polja.find(([k, , , o = {}]) => o.num && String(fd[k] || '').trim() && unesiBroj(fd[k]).greska);
        if (losBroj) { dlg.querySelector('[data-fd-greska]').textContent = `${losBroj[1]}: upišite broj.`; dlg.querySelector(`[name="${losBroj[0]}"]`).focus(); return; }
        kraj(fd);
      };
    });
  }

  function obavijest(naslov, tekst) {
    dlg.innerHTML = `<h2>${h(naslov)}</h2><p>${h(tekst)}</p><div class="dialog-actions"><button class="btn" type="button" data-fd-ok>U redu</button></div>`;
    dlg.showModal();
    dlg.querySelector('[data-fd-ok]').focus();
    return new Promise((resolve) => {
      const kraj = () => { dlg.close(); resolve(); };
      dlg.querySelector('[data-fd-ok]').onclick = kraj;
      dlg.oncancel = (e) => { e.preventDefault(); kraj(); };
    });
  }

  return {
    otvori,
    napusti: () => (S.pogled === 'faktura' ? spremiOdmah() : Promise.resolve(true)),
  };
}

// Padajuća lista prijedloga ispod polja (kupci, artikli): strelice, Enter, Esc, klik.
function napraviCombo() {
  const box = document.createElement('div');
  box.className = 'combo-list fak-combo';
  box.hidden = true;
  box.innerHTML = '<ul role="listbox"></ul>';
  document.body.append(box);
  const ul = box.firstChild;
  let stavke = [];
  let aktivna = -1;
  let input = null;
  let naIzbor = null;
  box.addEventListener('mousedown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) izaberi(Number(li.dataset.i)); });
  function smjesti() {
    if (!input?.isConnected) { zatvori(); return; }
    const r = input.getBoundingClientRect();
    box.style.width = `${r.width}px`; // tačno koliko i polje
    box.style.left = `${r.left}px`;
    const ispod = window.innerHeight - r.bottom;
    box.style.top = `${ispod < box.offsetHeight + 8 && r.top > box.offsetHeight + 8 ? r.top - box.offsetHeight - 4 : r.bottom + 4}px`;
  }
  function zatvori() { box.hidden = true; input?.classList.remove('is-otvoren'); input = null; }
  function izaberi(i) { const s = stavke[i]; const fn = naIzbor; zatvori(); if (s) fn?.(s); }
  function prikazi(inp, lista, fn) {
    if (input !== inp) input?.classList.remove('is-otvoren');
    input = inp;
    naIzbor = fn;
    stavke = lista.slice(0, 60);
    aktivna = -1;
    if (!stavke.length) { zatvori(); return; }
    ul.innerHTML = stavke.map((s, i) => `<li role="option" data-i="${i}">${h(s.tekst)}${s.opis ? ` <small>${h(s.opis)}</small>` : ''}</li>`).join('');
    box.hidden = false;
    inp.classList.add('is-otvoren');
    smjesti();
  }
  function tipka(e) {
    if (box.hidden) return false;
    if (e.key === 'ArrowDown') aktivna = Math.min(stavke.length - 1, aktivna + 1);
    else if (e.key === 'ArrowUp') aktivna = Math.max(0, aktivna - 1);
    else if (e.key === 'Enter' && aktivna >= 0) { e.preventDefault(); izaberi(aktivna); return true; } else if (e.key === 'Escape') { e.preventDefault(); zatvori(); return true; } else return false;
    e.preventDefault();
    ul.querySelectorAll('li').forEach((li, i) => li.classList.toggle('is-active', i === aktivna));
    ul.children[aktivna]?.scrollIntoView({ block: 'nearest' });
    return true;
  }
  return { prikazi, zatvori, tipka, smjesti, get otvoren() { return !box.hidden; }, get input() { return input; } };
}
