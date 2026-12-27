/* Prikaz i unos datuma i brojeva kao u Accessu s bosanskim postavkama: datum dd.mm.yy, decimalni zarez. */

const pad = (n) => String(n).padStart(2, '0');

// Format "dd/mm/yy" iz Accessa: "/" je regionalni separator, pa se prikazuje 18.12.26.
export function prikaziDatum(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y.slice(2)}`;
}

// Trenutak (ISO) kao 19.12.26 u 14:05
export function kada(iso) {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} u ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Prihvata 18.12.26, 18.12.2026, 18/12/26, 18-12-2026, 18.12 (tekuća godina) i 18 (tekući mjesec).
export function unesiDatum(tekst) {
  const t = tekst.trim();
  if (!t) return { vrijednost: null };
  const danas = new Date();
  const dijelovi = t.split(/[./\-\s]+/).filter(Boolean).map(Number);
  if (dijelovi.some(Number.isNaN) || dijelovi.length > 3) return { greska: 'Datum nije ispravan' };
  let [d, m = danas.getMonth() + 1, y = danas.getFullYear()] = dijelovi;
  if (y < 100) y += 2000;
  const datum = new Date(y, m - 1, d);
  if (datum.getFullYear() !== y || datum.getMonth() !== m - 1 || datum.getDate() !== d) return { greska: 'Datum nije ispravan' };
  return { vrijednost: `${y}-${pad(m)}-${pad(d)}` };
}

export const danasIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// "Fixed" u Accessu: dvije decimale, bez razdvajanja hiljada.
export function fiksno(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  return (Math.round(n * 100) / 100).toFixed(2).replace('-0.00', '0.00').replace('.', ',');
}

// Opšti broj (bez formata u Accessu): onoliko decimala koliko ima, sa zarezom.
export function broj(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  return String(Math.round(n * 1e6) / 1e6).replace('.', ',');
}

// Iznos s tačkom za hiljade i zarezom za decimale (ne oslanja se na jezik preglednika).
export function km(n) {
  const v = Math.round((n || 0) * 100) / 100;
  const [cijeli, dec] = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '-' : ''}${cijeli.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

// Cijena: bar 2 decimale, a ako ih je upisano više, sve (0,2 -> 0,20; 0,2125 -> 0,2125).
export function cijena(n, hiljade = false) {
  if (n === null || n === undefined || n === '') return '';
  const [cijeli, dec = ''] = Number(n).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 }).split('.');
  return `${hiljade ? cijeli.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : cijeli},${dec.padEnd(2, '0')}`;
}

// Cijeli broj s tačkom za hiljade: 4737 -> 4.737
export const cijeli = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// Kratki zapis za osu grafa: 12.000 -> 12 hilj.
export function kratko(n) {
  if (n >= 1e6) return `${Math.round(n / 1e5) / 10} mil.`;
  if (n >= 1e3) return `${Math.round(n / 100) / 10} hilj.`;
  return String(Math.round(n));
}

export function unesiBroj(tekst) {
  const t = tekst.trim().replace(/\s/g, '');
  if (!t) return { vrijednost: null };
  const n = Number(t.replace(',', '.'));
  if (!Number.isFinite(n)) return { greska: 'Unesite broj' };
  return { vrijednost: n };
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// LIKE iz Accessa: * bilo šta, ? jedan znak, # cifra; bez razlike velikih i malih slova.
export function like(uzorak) {
  const re = uzorak.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/#/g, '\\d');
  return new RegExp(`^${re}$`, 'i');
}
