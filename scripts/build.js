/*
 * Izgradnja stranice za Vercel (vercel.json: buildCommand, outputDirectory "dist").
 *
 * 1. Kopira stranicu u dist/ (samo ono što treba biti javno: bez scripts/, README i slično).
 * 2. Ako je Firebase podešen (admin/js/firebase-config.js), preuzme sadržaj iz admina:
 *    školjke i cijene, WhatsApp broj, sate dostave, tekstove, kontakt, politiku privatnosti i fotografije, i upiše ih u dist/.
 * 3. Pokrene prerender nad dist/, da kartice, JSON-LD, robots.txt i sitemap.xml budu usklađeni.
 *
 * Ako je u adminu nešto neispravno ili Firestore nije dostupan, izgradnja stane s greškom,
 * pa na stranici ostaje prethodna verzija.
 *
 *   node scripts/build.js                         (na Vercelu)
 *   node scripts/build.js --sadrzaj proba.json    (lokalna proba: { sadrzaj, fotografije } umjesto Firestorea)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const JAVNO = ['index.html', 'webshop.html', 'privatnost.html', 'favicon.ico', 'robots.txt', 'sitemap.xml', 'css', 'js', 'assets', 'admin'];
const STRANICE = ['index.html', 'webshop.html', 'privatnost.html'];

/* ---------- Pomoćno ---------- */

const escTekst = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escAtr = (s) => escTekst(s).replace(/"/g, '&quot;');
const cifre = (t) => String(t || '').replace(/\D/g, '');
function medjunarodni(t) {
  let d = cifre(t);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `387${d.slice(1)}`;
  return d;
}
function postaviAtribut(tag, ime, vrijednost) {
  const re = new RegExp(`(\\s${ime}=")[^"]*(")`);
  if (!re.test(tag)) throw new Error(`Nema atributa ${ime} u ${tag.slice(0, 80)}`);
  return tag.replace(re, (_, a, b) => `${a}${escAtr(vrijednost)}${b}`);
}
const atribut = (tag, ime) => tag.match(new RegExp(`\\s${ime}="([^"]*)"`))?.[1];
function jednom(html, re, fn, opis) {
  let n = 0;
  const out = html.replace(re, (...m) => { n++; return fn(...m); });
  if (n === 0) throw new Error(`Nije nađeno: ${opis}`);
  return out;
}

/* ---------- Firestore (javno čitanje, pravila dozvoljavaju čitanje sadržaja svima) ---------- */

function vrijednost(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(vrijednost);
  if ('mapValue' in v) return polja(v.mapValue.fields);
  throw new Error(`Nepoznat tip u Firestoreu: ${Object.keys(v)}`);
}
const polja = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, vrijednost(v)]));

async function izFirestorea(projectId) {
  const baza = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  // Zadnja objavljena verzija (dugme "Objavi" u adminu); stariji sadržaj bez nje: radna verzija.
  let r = await fetch(`${baza}/sadrzaj/objava`);
  if (r.status === 404) r = await fetch(`${baza}/sadrzaj/stranica`);
  if (r.status === 404) return { sadrzaj: null, fotografije: [] };
  if (!r.ok) throw new Error(`Firestore sadrzaj: ${r.status} ${await r.text()}`);
  const sadrzaj = polja((await r.json()).fields);
  const fotografije = [];
  let token = '';
  do {
    const f = await fetch(`${baza}/fotografije?pageSize=4${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
    if (!f.ok) throw new Error(`Firestore fotografije: ${f.status} ${await f.text()}`);
    const j = await f.json();
    for (const d of j.documents || []) fotografije.push({ id: d.name.split('/').pop(), ...polja(d.fields) });
    token = j.nextPageToken;
  } while (token);
  return { sadrzaj, fotografije };
}

/* ---------- Provjera (ista pravila kao u adminu) ---------- */

function provjeri(s) {
  const p = s.polja || {};
  const g = [];
  if (medjunarodni(p['narudzbe.whatsapp']).length < 10) g.push('WhatsApp broj');
  const od = Number(p['narudzbe.dostavaOd']);
  const doS = Number(p['narudzbe.dostavaDo']);
  if (!Number.isInteger(od) || !Number.isInteger(doS) || od < 0 || doS > 24 || od >= doS) g.push('sati dostave');
  if (cifre(p['kontakt.telefon1']).length < 6) g.push('telefon 1');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p['kontakt.email'] || '')) g.push('e-mail');
  if (p['kontakt.facebook'] && !/^https:\/\/(www\.|m\.)?facebook\.com\//.test(p['kontakt.facebook'])) g.push('Facebook');
  if (!Array.isArray(s.proizvodi) || !s.proizvodi.length) g.push('školjke');
  for (const x of s.proizvodi || []) {
    if (!x.name || !x.badge || !x.desc || !(x.price > 0) || !Number.isInteger(x.eggs) || !Array.isArray(x.tray)) g.push(`školjka "${x.name || '?'}"`);
  }
  if (s.politika && !ispravnaPolitika(s.politika)) g.push('politika privatnosti');
  if (g.length) throw new Error(`Sadržaj iz admina nije ispravan: ${g.join(', ')}. Ispravite u adminu pa objavite ponovo.`);
}

// Oblik blokova je opisan u admin/js/politika.js.
const DOZVOLJEN_LINK = /^(https?:\/\/|mailto:|tel:)[^\s"<>]+$/i;
const ispravnaPolitika = ({ datum, blokovi }) => /^\d{4}-(0[1-9]|1[0-2])-\d\d$/.test(datum || '')
  && Array.isArray(blokovi) && blokovi.some((b) => b.v !== 'h2')
  && blokovi.every((b) => ['h2', 'p', 'li'].includes(b.v) && Array.isArray(b.d) && b.d.length
    && b.d.every((x) => (x.k ? ['email', 'telefon1'].includes(x.k) : typeof x.t === 'string' && x.t && (!x.a || DOZVOLJEN_LINK.test(x.a)))));

/* ---------- Upis sadržaja ---------- */

function upisiConfig(s) {
  globalThis.window = {};
  require(path.join(ROOT, 'js/config.js'));
  const stari = window.FARMA;
  const p = s.polja;
  const novi = {
    ...stari,
    whatsapp: medjunarodni(p['narudzbe.whatsapp']),
    email: p['kontakt.email'].trim(),
    kontakt: {
      telefoni: [p['kontakt.telefon1'], p['kontakt.telefon2']].map((t) => (t || '').trim()).filter(Boolean),
      adresa: (p['kontakt.adresa'] || stari.kontakt.adresa).trim(),
      facebook: (p['kontakt.facebook'] || '').trim(),
    },
    deliveryHours: { from: Number(p['narudzbe.dostavaOd']), to: Number(p['narudzbe.dostavaDo']) },
    products: s.proizvodi.map((x) => ({
      id: String(x.id), name: x.name.trim(), badge: x.badge.trim(), desc: x.desc.trim(),
      price: x.price, eggs: x.eggs, tray: x.tray, eggScale: x.eggScale ?? 0.84, max: x.max ?? 99,
    })),
  };
  fs.writeFileSync(
    path.join(DIST, 'js/config.js'),
    `/* Napravljeno pri objavi (scripts/build.js): js/config.js iz repoa + sadržaj iz admina. */\nwindow.FARMA = ${JSON.stringify(novi, null, 2)};\n`,
  );
  return { stari, novi };
}

function upisiTekstove(html, s, { stari, novi }) {
  const p = s.polja;
  // Tekstovi označeni s data-uredi="kljuc"
  html = html.replace(/(<(\w+)\b[^>]*\sdata-uredi="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/g, (m, otv, _tag, kljuc, _stari, zat) => (
    typeof p[kljuc] === 'string' && p[kljuc].trim() ? `${otv}${escTekst(p[kljuc].trim())}${zat}` : m
  ));
  // Telefoni: link i vidljivi broj (zadnji tekst prije </a>)
  for (const n of [1, 2]) {
    const broj = (p[`kontakt.telefon${n}`] || '').trim();
    const re = new RegExp(`(<a\\b[^>]*\\sdata-telefon="${n}"[^>]*>)([\\s\\S]*?)([^<>]*)(</a>)`, 'g');
    if (!broj) {
      html = html.replace(new RegExp(`\\s+ili\\s+<a\\b[^>]*\\sdata-telefon="${n}"[^>]*>[\\s\\S]*?</a>`, 'g'), '');
      html = html.replace(new RegExp(`\\s*<a\\b[^>]*\\sdata-telefon="${n}"[^>]*>[\\s\\S]*?</a>`, 'g'), '');
      continue;
    }
    html = html.replace(re, (m, otv, sredina, _tekst, zat) => `${postaviAtribut(otv, 'href', `tel:+${medjunarodni(broj)}`)}${sredina}${escTekst(broj)}${zat}`);
  }
  // E-mail: svuda unutar linka označenog s data-email
  html = html.replace(/<a\b[^>]*\sdata-email\b[^>]*>[\s\S]*?<\/a>/g, (m) => m.split(stari.email).join(escAtr(novi.email)));
  // Facebook i WhatsApp link u kontaktu (site.js ga i sam postavi, ovo je za rad bez JavaScripta)
  html = html.replace(/<a\b[^>]*\sdata-facebook\b[^>]*>/g, (tag) => (novi.kontakt.facebook ? postaviAtribut(tag, 'href', novi.kontakt.facebook) : tag));
  html = html.replace(/<a\b[^>]*\sdata-wa-contact\b[^>]*>/g, (tag) => postaviAtribut(tag, 'href', `https://wa.me/${novi.whatsapp}`));
  return html;
}

const MJESECI = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];

// Politika privatnosti iz admina. Kontakt se upiše sa starim vrijednostima, a upisiTekstove ga zamijeni kao i svuda.
function upisiPolitiku(html, { datum, blokovi }, stari) {
  const [g, m, d] = datum.split('-').map(Number);
  const dio = (x) => {
    if (x.k === 'email') return `<a href="mailto:${escAtr(stari.email)}" data-email>${escTekst(stari.email)}</a>`;
    if (x.k === 'telefon1') return `<a href="tel:+${medjunarodni(stari.kontakt.telefoni[0])}" data-telefon="1">${escTekst(stari.kontakt.telefoni[0])}</a>`;
    const t = x.b ? `<strong>${escTekst(x.t)}</strong>` : escTekst(x.t);
    return x.a ? `<a href="${escAtr(x.a)}"${/^http/i.test(x.a) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>` : t;
  };
  const redovi = [`<p class="legal-date">Posljednja izmjena: <time datetime="${datum}">${d}. ${MJESECI[m - 1]} ${g}.</time></p>`];
  blokovi.forEach((b, i) => {
    const t = b.d.map(dio).join('');
    if (b.v === 'li') {
      if (blokovi[i - 1]?.v !== 'li') redovi.push('<ul>');
      redovi.push(`  <li>${t}</li>`);
      if (blokovi[i + 1]?.v !== 'li') redovi.push('</ul>');
    } else redovi.push(b.v === 'h2' ? `<h2>${t}</h2>` : `<p${i === 0 ? ' class="legal-lead"' : ''}>${t}</p>`);
  });
  return jednom(html, /<!-- politika:start[^>]*-->[\s\S]*?<!-- politika:end -->/, () => `<!-- politika:start -->\n    ${redovi.join('\n    ')}\n    <!-- politika:end -->`, 'oznake politike');
}

// Fotografija iz admina: base64 verzije -> datoteke s hešom u imenu (slike se keširaju 7 dana).
function upisiSliku(f, k) {
  const m = /^data:image\/(webp|jpeg|png);base64,(.+)$/.exec(f.varijante?.[k] || '');
  if (!m) throw new Error(`Fotografija ${f.id}: nema verzije ${k}`);
  const bajtovi = Buffer.from(m[2], 'base64');
  const hash = crypto.createHash('sha256').update(bajtovi).digest('hex').slice(0, 10);
  const ime = `assets/img/admin/${f.id}-${k}-${hash}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.mkdirSync(path.join(DIST, 'assets/img/admin'), { recursive: true });
  fs.writeFileSync(path.join(DIST, ime), bajtovi);
  return ime;
}

function upisiFotografije(html, fotografije) {
  const po = new Map(fotografije.map((f) => [f.id, f]));
  const novaSlika = (f) => !!f?.varijante?.full;

  const hero = po.get('hero');
  if (hero) {
    const preload = [];
    html = jednom(html, /<picture class="hero-photo">[\s\S]*?<\/picture>/, (blok) => {
      let img = blok.match(/<img\b[^>]*>/)[0];
      const izvor = blok.match(/<source\b[^>]*>/)[0];
      let noviIzvor = izvor;
      if (novaSlika(hero)) {
        const full = upisiSliku(hero, 'full');
        const tel = upisiSliku(hero, 'telefon');
        preload.push([atribut(img, 'src'), full], [atribut(izvor, 'srcset'), tel]);
        img = postaviAtribut(img, 'src', full);
        noviIzvor = postaviAtribut(izvor, 'srcset', tel);
      }
      if (hero.alt?.trim()) img = postaviAtribut(img, 'alt', hero.alt.trim());
      return blok.replace(/<img\b[^>]*>/, img).replace(izvor, noviIzvor);
    }, 'hero');
    // Isti putevi su i u <link rel="preload"> u zaglavlju.
    for (const [stari, novi] of preload) html = html.split(`href="${stari}"`).join(`href="${novi}"`);
  }

  for (const [id, klasa] of [['o-nama', 'about-frame-big'], ['o-nama-pile', 'about-frame-small']]) {
    const f = po.get(id);
    if (!f) continue;
    html = jednom(html, new RegExp(`(<span class="about-frame ${klasa}">)(<img\\b[^>]*>)`), (_, otv, img) => {
      if (novaSlika(f)) img = postaviAtribut(img, 'src', upisiSliku(f, 'full'));
      if (f.alt?.trim()) img = postaviAtribut(img, 'alt', f.alt.trim());
      return otv + img;
    }, id);
  }

  let i = 0;
  html = html.replace(/<button class="g-item"[^>]*>[\s\S]*?<\/button>/g, (btn) => {
    const f = po.get(`galerija-${++i}`);
    if (!f) return btn;
    let otv = btn.match(/^<button\b[^>]*>/)[0];
    let img = btn.match(/<img\b[^>]*>/)[0];
    if (novaSlika(f)) {
      const full = upisiSliku(f, 'full');
      const s800 = upisiSliku(f, '800');
      const s480 = upisiSliku(f, '480');
      const w = f.sirine || {};
      otv = postaviAtribut(otv, 'data-full', full);
      img = postaviAtribut(img, 'src', s800);
      img = postaviAtribut(img, 'srcset', `${s480} ${w['480'] || 480}w, ${s800} ${w['800'] || 800}w, ${full} ${w.full || f.sirina}w`);
    }
    if (f.natpis?.trim()) otv = postaviAtribut(otv, 'data-caption', f.natpis.trim());
    if (f.alt?.trim()) img = postaviAtribut(img, 'alt', f.alt.trim());
    return btn.replace(/^<button\b[^>]*>/, otv).replace(/<img\b[^>]*>/, img);
  });
  return html;
}

/* ---------- Glavni tok ---------- */

async function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST);
  for (const f of JAVNO) fs.cpSync(path.join(ROOT, f), path.join(DIST, f), { recursive: true });

  const arg = process.argv.indexOf('--sadrzaj');
  const projectId = fs.readFileSync(path.join(ROOT, 'admin/js/firebase-config.js'), 'utf8').match(/projectId:\s*'([^']*)'/)?.[1];
  let izvor = null;
  if (arg > -1) {
    izvor = JSON.parse(fs.readFileSync(process.argv[arg + 1], 'utf8'));
    console.log('sadržaj iz datoteke', process.argv[arg + 1]);
  } else if (projectId) {
    izvor = await izFirestorea(projectId);
    console.log(`sadržaj iz Firestorea (${projectId}):`, izvor.sadrzaj ? 'ima' : 'nema još', `, fotografija: ${izvor.fotografije.length}`);
  } else {
    console.log('Firebase nije podešen, stranica ide kako je u repou.');
  }

  if (izvor?.sadrzaj) {
    provjeri(izvor.sadrzaj);
    const cfg = upisiConfig(izvor.sadrzaj);
    for (const ime of STRANICE) {
      const p = path.join(DIST, ime);
      let html = fs.readFileSync(p, 'utf8');
      if (ime === 'privatnost.html' && izvor.sadrzaj.politika) html = upisiPolitiku(html, izvor.sadrzaj.politika, cfg.stari);
      html = upisiTekstove(html, izvor.sadrzaj, cfg);
      if (ime === 'index.html') html = upisiFotografije(html, izvor.fotografije || []);
      fs.writeFileSync(p, html);
    }
  }

  execFileSync(process.execPath, [path.join(ROOT, 'scripts/prerender.js'), DIST], { stdio: 'inherit' });
  console.log('gotovo: dist/');
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
