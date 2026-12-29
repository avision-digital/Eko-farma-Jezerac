/*
 * POST /api/objavi: pokreće novu izgradnju stranice kad vlasnik u adminu pritisne "Objavi na stranici".
 *
 * Provjerava Firebase ID token (potpis Googleovim javnim certifikatom, projekat, rok važenja)
 * i da je prijavljen baš vlasnik (vlasnikUid), pa tek onda pozove Vercel deploy hook.
 * Na Vercelu treba varijabla DEPLOY_HOOK_URL; projectId i vlasnikUid su u admin/js/firebase-config.js.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CERTIFIKATI = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let kes = { certifikati: null, do: 0 };

function konfiguracija() {
  const tekst = fs.readFileSync(path.join(process.cwd(), 'admin/js/firebase-config.js'), 'utf8');
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || tekst.match(/projectId:\s*'([^']*)'/)?.[1],
    vlasnikUid: process.env.OWNER_UID || tekst.match(/vlasnikUid\s*=\s*'([^']*)'/)?.[1],
  };
}

async function certifikati() {
  if (kes.certifikati && Date.now() < kes.do) return kes.certifikati;
  const r = await fetch(CERTIFIKATI);
  if (!r.ok) throw new Error('Google certifikati nisu dostupni');
  const sekundi = Number((r.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  kes = { certifikati: await r.json(), do: Date.now() + sekundi * 1000 };
  return kes.certifikati;
}

async function provjeriToken(token, projectId) {
  const dijelovi = token.split('.');
  if (dijelovi.length !== 3) return null;
  const [h, p, potpis] = dijelovi;
  let zaglavlje;
  let sadrzaj;
  try {
    zaglavlje = JSON.parse(Buffer.from(h, 'base64url'));
    sadrzaj = JSON.parse(Buffer.from(p, 'base64url'));
  } catch { return null; }
  if (zaglavlje?.alg !== 'RS256' || !sadrzaj) return null;
  const svi = await certifikati();
  const pem = Object.hasOwn(svi, zaglavlje.kid) ? svi[zaglavlje.kid] : null;
  if (!pem) return null;
  const kljuc = new crypto.X509Certificate(pem).publicKey;
  if (!crypto.verify('sha256', Buffer.from(`${h}.${p}`), kljuc, Buffer.from(potpis, 'base64url'))) return null;
  const sada = Date.now() / 1000;
  if (sadrzaj.aud !== projectId || sadrzaj.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (!(sadrzaj.exp > sada) || !(sadrzaj.iat <= sada + 60) || !sadrzaj.sub) return null;
  return sadrzaj;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ greska: 'Dozvoljen je samo POST.' });
  }
  const { projectId, vlasnikUid } = konfiguracija();
  const hook = process.env.DEPLOY_HOOK_URL;
  const fali = [!projectId && 'projectId', !vlasnikUid && 'vlasnikUid', !hook && 'DEPLOY_HOOK_URL na Vercelu'].filter(Boolean);
  if (fali.length) return res.status(500).json({ greska: `Objava još nije podešena, nedostaje: ${fali.join(', ')}.` });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let korisnik;
  try {
    korisnik = token && await provjeriToken(token, projectId);
  } catch (e) {
    console.error(e);
    return res.status(503).json({ greska: 'Provjera prijave trenutno nije moguća, probajte ponovo.' });
  }
  if (!korisnik) return res.status(401).json({ greska: 'Prijava je istekla. Odjavite se i prijavite ponovo.' });
  if (korisnik.sub !== vlasnikUid) return res.status(403).json({ greska: 'Ovaj nalog nema pravo objave.' });

  const r = await fetch(hook, { method: 'POST' });
  if (!r.ok) {
    console.error('deploy hook', r.status, await r.text());
    return res.status(502).json({ greska: 'Vercel nije prihvatio objavu, probajte ponovo za minutu.' });
  }
  return res.status(200).json({ ok: true });
};
