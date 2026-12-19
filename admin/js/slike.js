/*
 * Priprema fotografije u pregledniku: izreže je na oblik mjesta na stranici (sredina slike),
 * napravi tražene širine i spremi kao WebP. Sve verzije zajedno moraju stati u jedan Firestore
 * dokument (najviše 1 MB), pa se kvalitet po potrebi spušta.
 */
const GRANICA = 900_000; // znakova base64 za sve verzije jedne fotografije

function nacrtaj(bmp, izrez, sirina, visina) {
  const c = document.createElement('canvas');
  c.width = sirina;
  c.height = visina;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, izrez.x, izrez.y, izrez.w, izrez.h, 0, 0, sirina, visina);
  return c;
}

// Safari ne zna praviti WebP iz canvasa i vrati PNG; tada JPEG.
function kodiraj(c, kvalitet) {
  const webp = c.toDataURL('image/webp', kvalitet);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', kvalitet);
}

/**
 * @param {File} file
 * @param {number} omjer širina / visina mjesta na stranici
 * @param {{k: string, w: number}[]} verzije npr. [{k: 'full', w: 1400}, {k: '800', w: 800}]
 * @returns {Promise<{varijante: Record<string, string>, sirine: Record<string, number>, sirina: number, visina: number}>}
 */
export async function pripremiSliku(file, omjer, verzije) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Ovu fotografiju preglednik ne može otvoriti. Pošaljite JPG, PNG ili WebP.');
  }
  let w = bmp.width;
  let h = bmp.height;
  if (w / h > omjer) w = Math.round(h * omjer); else h = Math.round(w / omjer);
  const izrez = { x: Math.round((bmp.width - w) / 2), y: Math.round((bmp.height - h) / 2), w, h };

  let mjerilo = 1;
  for (let pokusaj = 0; pokusaj < 8; pokusaj++) {
    const kvalitet = Math.max(0.5, 0.82 - pokusaj * 0.08);
    if (pokusaj >= 4) mjerilo *= 0.85;
    const varijante = {};
    const sirine = {};
    let sirina = 0;
    let visina = 0;
    for (const { k, w: zeljena } of verzije) {
      const sw = Math.max(1, Math.round(Math.min(zeljena * mjerilo, izrez.w)));
      const sh = Math.max(1, Math.round(sw / omjer));
      varijante[k] = kodiraj(nacrtaj(bmp, izrez, sw, sh), kvalitet);
      sirine[k] = sw;
      if (k === 'full') { sirina = sw; visina = sh; }
    }
    const ukupno = Object.values(varijante).reduce((s, v) => s + v.length, 0);
    if (ukupno <= GRANICA) { bmp.close(); return { varijante, sirine, sirina, visina }; }
  }
  bmp.close();
  throw new Error('Fotografija je prevelika i nakon smanjivanja. Probajte drugu.');
}
