/*
 * Podaci za admin i CRM: prijava, troškovi, sadržaj stranice i fotografije.
 *
 * Troškovi su u Firestoreu grupisani po mjesecima (troskovi/2026-12, troskovi/bez-datuma), a svaki red je
 * polje "redovi.<id>" u dokumentu svog mjeseca. Učitavanje svih ~4.700 redova je tako oko 40 čitanja,
 * a izmjena jednog polja jedan upis, bez čitanja, pa sve staje u besplatni Firebase plan.
 * Dokument troskovi/_meta (kad je preuzeta zadnja rezervna kopija) nije mjesec i ne sadrži redove.
 *
 * Fakture su isto po mjesecima (fakture/2026-12, polje "racuni.<id>"), a šifarnici su u tri dokumenta:
 * fakture/_kupci (kupci.<id>), fakture/_artikli (artikli.<id>) i fakture/_postavke (zaglavlje, veza s kasom...).
 *
 * Bez Firebase konfiguracije, na localhostu radi probni način: isti podaci, ali u pregledniku (localStorage).
 */
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.4.0'; // ista verzija mora biti i u vercel.json (Content-Security-Policy)
const LOKALNO = ['localhost', '127.0.0.1'].includes(location.hostname);
export const probniNacin = !firebaseConfig.projectId && LOKALNO;

// Polja reda tačno kao u Accessu (tabela troskovi), sa zadanim vrijednostima za novi red.
export const POLJA = ['datum', 'opis', 'uplata', 'isplata', 'bdk', 'dob', 'kol', 'jm', 'cjn', 'nisp', 'tdk', 'iz1', 'iz2', 'iz3', 'iz4', 'pr'];
export const noviRed = () => ({ datum: null, opis: null, uplata: 0, isplata: 0, bdk: null, dob: null, kol: 0, jm: null, cjn: 0, nisp: null, tdk: null, iz1: 0, iz2: 0, iz3: 0, iz4: 0, pr: null });
export const mjesecOd = (datum) => (datum ? datum.slice(0, 7) : 'bez-datuma');
export const noviId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* ---------- Firebase ---------- */

// Rezultat ili, ako ne stigne na vrijeme, zamjena.
const najduze = (obecanje, ms, zamjena) => Promise.race([obecanje, new Promise((r) => { setTimeout(() => r(zamjena), ms); })]);

async function firebasePozadina() {
  const [{ initializeApp }, auth, fs] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  // Bez popup/redirect prijave: tako se ne učitava Googleov iframe, pa CSP admina ostaje uzak.
  const a = auth.initializeAuth(app, { persistence: [auth.indexedDBLocalPersistence, auth.browserLocalPersistence, auth.browserSessionPersistence] });
  const db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() });
  const red = (mjesec) => fs.doc(db, 'troskovi', mjesec);
  const fak = (id) => fs.doc(db, 'fakture', id);

  return {
    naziv: 'firebase',
    pratiPrijavu: (fn) => auth.onAuthStateChanged(a, (k) => fn(k ? { email: k.email, uid: k.uid } : null)),
    // ostani: prijava se pamti na uređaju; inače samo dok je ovaj tab otvoren (trajanje: sesija.js).
    async prijava(email, lozinka, ostani) {
      if (ostani) await auth.setPersistence(a, auth.indexedDBLocalPersistence).catch(() => auth.setPersistence(a, auth.browserLocalPersistence));
      else await auth.setPersistence(a, auth.browserSessionPersistence);
      return auth.signInWithEmailAndPassword(a, email, lozinka);
    },
    // Da li su sve izmjene stigle na server (bez interneta čekaju u pregledniku).
    sveJePoslano: () => najduze(fs.waitForPendingWrites(db).then(() => true), 5000, false),
    // Prvo se briše lokalna kopija baze, pa odjava: poslije odjave se stranica odmah ponovo učita. Ostalim otvorenim
    // tabovima Firestore sam zatvori bazu. Poslije ovoga se baza u ovom tabu više ne može koristiti.
    async odjava() {
      await najduze(fs.terminate(db).then(() => fs.clearIndexedDbPersistence(db)).catch(console.warn), 5000);
      await auth.signOut(a);
    },
    token: () => a.currentUser?.getIdToken(),

    async ucitajTroskove() {
      const snimak = await fs.getDocs(fs.collection(db, 'troskovi'));
      const redovi = [];
      snimak.forEach((d) => {
        if (d.id.startsWith('_')) return;
        for (const [id, r] of Object.entries(d.data().redovi || {})) redovi.push({ ...r, id });
      });
      return redovi;
    },
    // Upis jednog reda u dokument njegovog mjeseca; ako mu se mjesec promijenio, briše se iz starog.
    async spremiRed(r, stariMjesec) {
      const { id, ...podaci } = r;
      const mjesec = mjesecOd(r.datum);
      const batch = fs.writeBatch(db);
      batch.set(red(mjesec), { redovi: { [id]: podaci } }, { merge: true });
      if (stariMjesec && stariMjesec !== mjesec) batch.update(red(stariMjesec), { [`redovi.${id}`]: fs.deleteField() });
      await batch.commit();
    },
    obrisiRed: ({ id, mjesec }) => fs.updateDoc(red(mjesec), { [`redovi.${id}`]: fs.deleteField() }),
    // Vraćanje iz kopije (ili uvoz iz Accessa): svaki mjesec se upisuje cijeli, a mjeseci kojih više nema se brišu.
    // Sve je jedan upis (batch): ili se upiše sve, ili ništa.
    async uvezi(redovi) {
      const poMjesecu = {};
      for (const r of redovi) {
        const { id, ...podaci } = r;
        (poMjesecu[mjesecOd(r.datum)] ||= {})[id] = podaci;
      }
      const postojeci = await fs.getDocs(fs.collection(db, 'troskovi'));
      const batch = fs.writeBatch(db);
      postojeci.forEach((d) => { if (!poMjesecu[d.id] && !d.id.startsWith('_')) batch.delete(d.ref); });
      for (const [mjesec, mapa] of Object.entries(poMjesecu)) batch.set(red(mjesec), { redovi: mapa });
      await batch.commit();
    },
    async ucitajMeta() {
      const d = await fs.getDoc(red('_meta'));
      return d.exists() ? d.data() : {};
    },
    spremiMeta: (m) => fs.setDoc(red('_meta'), m, { merge: true }),

    // Fakture: sve odjednom (mjeseci i šifarnici), pri prvom otvaranju taba.
    async ucitajFakture() {
      const snimak = await fs.getDocs(fs.collection(db, 'fakture'));
      const rez = { fakture: [], kupci: {}, artikli: {}, postavke: {} };
      snimak.forEach((d) => {
        const p = d.data();
        if (d.id === '_kupci') rez.kupci = p.kupci || {};
        else if (d.id === '_artikli') rez.artikli = p.artikli || {};
        else if (d.id === '_postavke') rez.postavke = p;
        else if (!d.id.startsWith('_')) for (const [id, f] of Object.entries(p.racuni || {})) rez.fakture.push({ ...f, id });
      });
      return rez;
    },
    // mergeFields: faktura se upisuje cijela (polja koja više nema se ne zadržavaju), ostale fakture mjeseca ostaju.
    async spremiFakturu(f, stariMjesec) {
      const { id, ...podaci } = f;
      const mjesec = mjesecOd(f.datum);
      const batch = fs.writeBatch(db);
      batch.set(fak(mjesec), { racuni: { [id]: podaci } }, { mergeFields: [`racuni.${id}`] });
      if (stariMjesec && stariMjesec !== mjesec) batch.update(fak(stariMjesec), { [`racuni.${id}`]: fs.deleteField() });
      await batch.commit();
    },
    // Uvoz iz Accessa (scripts/fakture-uvoz.js): sve u jednom upisu, pa uđe ili sve ili ništa.
    // Id-evi su iz Accessa: ponovljen uvoz ne pravi duplikate, a fakture napravljene u CRM-u se ne diraju.
    async uveziFakture({ fakture, kupci = {}, artikli = {}, postavke = {}, obrisi = [] }) {
      const mjeseci = {};
      for (const { id, ...f } of fakture) (mjeseci[mjesecOd(f.datum)] ||= {})[id] = f;
      const batch = fs.writeBatch(db);
      const upisi = (dok, polje, mapa) => { const k = Object.keys(mapa); if (k.length) batch.set(fak(dok), { [polje]: mapa }, { mergeFields: k.map((id) => `${polje}.${id}`) }); };
      for (const { id, mjesec } of obrisi) batch.update(fak(mjesec), { [`racuni.${id}`]: fs.deleteField() }); // faktura kojoj se promijenio mjesec
      for (const [m, racuni] of Object.entries(mjeseci)) upisi(m, 'racuni', racuni);
      upisi('_kupci', 'kupci', kupci);
      upisi('_artikli', 'artikli', artikli);
      if (Object.keys(postavke).length) batch.set(fak('_postavke'), postavke, { merge: true });
      await batch.commit();
    },
    obrisiFakturu: ({ id, mjesec }) => fs.updateDoc(fak(mjesec), { [`racuni.${id}`]: fs.deleteField() }),
    // vrsta: 'kupci' ili 'artikli'
    spremiSifru: (vrsta, id, podaci) => fs.setDoc(fak(`_${vrsta}`), { [vrsta]: { [id]: podaci } }, { mergeFields: [`${vrsta}.${id}`] }),
    obrisiSifru: (vrsta, id) => fs.updateDoc(fak(`_${vrsta}`), { [`${vrsta}.${id}`]: fs.deleteField() }),
    spremiPostavkeFaktura: (p) => fs.setDoc(fak('_postavke'), p, { merge: true }),

    async ucitajSadrzaj() {
      const d = await fs.getDoc(fs.doc(db, 'sadrzaj', 'stranica'));
      return d.exists() ? d.data() : null;
    },
    spremiSadrzaj: (s) => fs.setDoc(fs.doc(db, 'sadrzaj', 'stranica'), s),
    spremiObjavu: (o) => fs.setDoc(fs.doc(db, 'sadrzaj', 'objava'), o),
    async ucitajFotografije() {
      const snimak = await fs.getDocs(fs.collection(db, 'fotografije'));
      return snimak.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    spremiFotografiju: (f) => { const { id, ...p } = f; return fs.setDoc(fs.doc(db, 'fotografije', id), p); },
    obrisiFotografiju: (id) => fs.deleteDoc(fs.doc(db, 'fotografije', id)),
  };
}

/* ---------- Probni način (samo localhost) ---------- */

function probnaPozadina() {
  const KLJUC = 'crm-proba-';
  const citaj = (k, z) => { try { return JSON.parse(localStorage.getItem(KLJUC + k)) ?? z; } catch { return z; } };
  const pisi = (k, v) => localStorage.setItem(KLJUC + k, JSON.stringify(v));
  let slusalac = () => {};
  const korisnik = () => citaj('korisnik', null);
  const pauza = () => new Promise((r) => setTimeout(r, 60));
  return {
    naziv: 'proba',
    pratiPrijavu: (fn) => { slusalac = fn; setTimeout(() => fn(korisnik()), 0); return () => {}; },
    async prijava(email) { pisi('korisnik', { email, uid: 'proba' }); slusalac(korisnik()); },
    sveJePoslano: async () => true,
    async odjava() { localStorage.removeItem(KLJUC + 'korisnik'); slusalac(null); },
    token: async () => 'proba',
    async ucitajTroskove() { await pauza(); return Object.entries(citaj('troskovi', {})).map(([id, r]) => ({ ...r, id })); },
    async spremiRed(r) { const sve = citaj('troskovi', {}); const { id, ...p } = r; sve[id] = p; pisi('troskovi', sve); await pauza(); },
    async obrisiRed({ id }) { const sve = citaj('troskovi', {}); delete sve[id]; pisi('troskovi', sve); await pauza(); },
    async uvezi(redovi) { const sve = {}; for (const { id, ...p } of redovi) sve[id] = p; pisi('troskovi', sve); },
    async ucitajMeta() { return citaj('meta', {}); },
    async spremiMeta(m) { pisi('meta', { ...citaj('meta', {}), ...m }); },
    async ucitajFakture() {
      await pauza();
      return { fakture: Object.entries(citaj('fakture', {})).map(([id, f]) => ({ ...f, id })), kupci: citaj('kupci', {}), artikli: citaj('artikli', {}), postavke: citaj('fpostavke', {}) };
    },
    async spremiFakturu(f) { const sve = citaj('fakture', {}); const { id, ...p } = f; sve[id] = p; pisi('fakture', sve); await pauza(); },
    async uveziFakture({ fakture, kupci = {}, artikli = {}, postavke = {} }) {
      pisi('fakture', { ...citaj('fakture', {}), ...Object.fromEntries(fakture.map(({ id, ...f }) => [id, f])) });
      pisi('kupci', { ...citaj('kupci', {}), ...kupci });
      pisi('artikli', { ...citaj('artikli', {}), ...artikli });
      pisi('fpostavke', { ...citaj('fpostavke', {}), ...postavke });
    },
    async obrisiFakturu({ id }) { const sve = citaj('fakture', {}); delete sve[id]; pisi('fakture', sve); await pauza(); },
    async spremiSifru(vrsta, id, p) { const sve = citaj(vrsta, {}); sve[id] = p; pisi(vrsta, sve); await pauza(); },
    async obrisiSifru(vrsta, id) { const sve = citaj(vrsta, {}); delete sve[id]; pisi(vrsta, sve); await pauza(); },
    async spremiPostavkeFaktura(p) { pisi('fpostavke', { ...citaj('fpostavke', {}), ...p }); await pauza(); },
    async ucitajSadrzaj() { return citaj('sadrzaj', null); },
    async spremiSadrzaj(s) { pisi('sadrzaj', s); },
    async spremiObjavu(o) { pisi('objava', o); },
    async ucitajFotografije() { return citaj('fotografije', []); },
    async spremiFotografiju(f) { const sve = citaj('fotografije', []).filter((x) => x.id !== f.id); sve.push(f); pisi('fotografije', sve); },
    async obrisiFotografiju(id) { pisi('fotografije', citaj('fotografije', []).filter((x) => x.id !== id)); },
  };
}

let pozadina;
export async function podaci() {
  if (!pozadina) {
    if (firebaseConfig.projectId) pozadina = await firebasePozadina();
    else if (probniNacin) pozadina = probnaPozadina();
    else throw new Error('Firebase još nije podešen (admin/js/firebase-config.js).');
  }
  return pozadina;
}
