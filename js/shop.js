/* Webshop: kartice, korpa, forma i slanje narudžbe preko WhatsAppa. */
(function () {
  'use strict';

  const { products, whatsapp, email, deliveryHours } = window.FARMA;
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ---------- Trajno pamćenje (samo na uređaju kupca) ---------- */

  const STORE_CART = 'jezerac-korpa';
  const STORE_CUSTOMER = 'jezerac-kupac';
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* privatni prozor */ } },
    remove(key) { try { localStorage.removeItem(key); } catch { /* privatni prozor */ } },
  };

  /* ---------- Stanje korpe ---------- */

  const cart = {};
  const saved = store.get(STORE_CART) || {};
  for (const p of products) {
    const qty = Number.parseInt(saved[p.id], 10);
    if (qty > 0) cart[p.id] = Math.min(qty, p.max);
  }

  const qtyOf = (id) => cart[id] || 0;
  const lines = () => products.filter((p) => qtyOf(p.id) > 0);
  const total = () => lines().reduce((sum, p) => sum + p.price * qtyOf(p.id), 0);
  const eggCount = () => lines().reduce((sum, p) => sum + p.eggs * qtyOf(p.id), 0);
  const itemCount = () => lines().reduce((sum, p) => sum + qtyOf(p.id), 0);

  const { money, esc, perEgg, stepperMarkup, cardsMarkup, productsKey } = window.FarmaCards;
  const shellsLabel = (n) => {
    if (n % 10 === 1 && n % 100 !== 11) return `${n} školjka`;
    if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) return `${n} školjke`;
    return `${n} školjki`;
  };

  /* ---------- Kartice proizvoda ---------- */

  // Kartice su već u HTML-u (scripts/prerender.js). Iscrtavaju se ponovo samo ako se config.js u međuvremenu promijenio.
  const productList = $('[data-products]');
  if (productList.dataset.key !== productsKey(products)) productList.innerHTML = cardsMarkup(products);

  /* ---------- Reference na elemente ---------- */

  const form = $('#order-form');
  const live = $('[data-live]');
  const itemsEl = $('[data-items]');
  const bar = $('[data-bar]');
  const sendButton = $('[data-send]');
  const sendError = $('[data-send-error]');
  const totalEl = $('[data-total]');
  const countEl = $('[data-cart-count]');
  const rows = new Map();

  /* ---------- Promjena količine ---------- */

  function setQty(id, value, { announce = true } = {}) {
    const p = byId[id];
    const previous = qtyOf(id);
    const next = Math.max(0, Math.min(p.max, Number.isFinite(value) ? value : 0));
    if (next > 0) cart[id] = next; else delete cart[id];

    renderCard(p);
    renderCart();
    store.set(STORE_CART, cart);

    if (next > previous) {
      replay($(`[data-product="${id}"]`), 'is-wave');
      replay(totalEl, 'bump');
      replay(countEl, 'bump');
      hideSendError();
    }
    if (announce && next !== previous) {
      const text = next === 0 ? `${p.name} uklonjena iz korpe.` : `${p.name}: ${next}.`;
      live.textContent = `${text} Ukupno ${money(total())}.`;
    }
  }

  function renderCard(p) {
    const card = $(`[data-product="${p.id}"]`);
    const qty = qtyOf(p.id);
    $('[data-add]', card).hidden = qty > 0;
    $('[data-stepper]', card).hidden = qty === 0;
    $('[data-qty]', card).value = qty;
    const badge = $('[data-badge]', card);
    badge.hidden = qty === 0;
    badge.textContent = `× ${qty}`;
  }

  function renderCart() {
    const current = lines();
    const empty = current.length === 0;

    // Redovi se ažuriraju po proizvodu, da fokus i animacije ostanu netaknuti. Uklonjeni red prvo blago nestane.
    for (const [id, row] of rows) {
      if (qtyOf(id) === 0) {
        rows.delete(id);
        row.classList.add('is-out');
        window.setTimeout(() => row.remove(), 200);
      }
    }
    current.forEach((p, index) => {
      let row = rows.get(p.id);
      if (!row) {
        row = document.createElement('li');
        row.dataset.row = p.id;
        row.innerHTML = `<span class="cart-name">${esc(p.name)}<small>${esc(p.desc)} · ${money(p.price)}</small></span>
          <b data-row-price></b>
          ${stepperMarkup(p)}
          <button class="cart-remove" type="button" data-remove aria-label="Ukloni: ${esc(p.name)}" data-tip="Ukloni"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>`;
        rows.set(p.id, row);
      }
      const next = current[index + 1] ? rows.get(current[index + 1].id) : null;
      const anchor = next && next.parentNode === itemsEl ? next : null;
      // Red koji upravo nestaje se ne broji, da se susjedni red ne premješta i ne animira ponovo.
      let after = row.nextSibling;
      while (after && after.classList.contains('is-out')) after = after.nextSibling;
      if (row.parentNode !== itemsEl || after !== anchor) itemsEl.insertBefore(row, anchor);
      $('[data-qty]', row).value = qtyOf(p.id);
      $('[data-row-price]', row).textContent = money(p.price * qtyOf(p.id));
    });

    $('[data-empty]').hidden = !empty;
    $('[data-clear]').hidden = empty;
    $('[data-line-eggs]').hidden = empty;
    $('[data-egg-count]').textContent = eggCount();
    totalEl.textContent = money(total());
    sendButton.hidden = empty;
    form.hidden = empty;

    countEl.textContent = itemCount();
    countEl.hidden = empty;

    bar.classList.toggle('has-items', !empty);
    $('[data-bar-total]').textContent = money(total());
    $('[data-bar-count]').textContent = empty ? '' : shellsLabel(itemCount());
    $('[data-bar-next]').tabIndex = empty ? -1 : 0;

    renderSend();
  }

  // Dugme vodi kroz korake: prvo do podataka, a kad su popunjeni, šalje.
  function renderSend() {
    const ready = isReady();
    sendButton.classList.toggle('btn-send', ready);
    $('[data-send-icon]').toggleAttribute('hidden', !ready);
    $('[data-send-fine]').hidden = !ready;
    $('[data-send-label]').textContent = ready ? 'Naruči' : 'Nastavi: podaci za dostavu';
  }

  /* ---------- Animacije ---------- */

  function replay(el, name) {
    if (!el || reduceMotion.matches) return;
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
    window.clearTimeout(el.replayTimer);
    // Klasa se skida poslije animacije, da se može ponovo pokrenuti.
    el.replayTimer = window.setTimeout(() => el.classList.remove(name), 1300);
  }

  /* ---------- Događaji na karticama i u korpi ---------- */

  function hostOf(el) {
    return el.closest('[data-product],[data-row]');
  }

  function idOf(host) {
    return host.dataset.product || host.dataset.row;
  }

  document.addEventListener('click', (event) => {
    const add = event.target.closest('[data-add]');
    if (add) {
      const card = hostOf(add);
      setQty(idOf(card), 1);
      $('[data-step="1"]', card).focus({ preventScroll: true });
      return;
    }

    const step = event.target.closest('[data-step]');
    if (step) {
      const host = hostOf(step);
      const next = qtyOf(idOf(host)) + Number(step.dataset.step);
      setQty(idOf(host), next);
      if (next <= 0) focusAfterRemoval(host);
      return;
    }

    const remove = event.target.closest('[data-remove]');
    if (remove) {
      setQty(idOf(hostOf(remove)), 0);
      $('#cart-title').focus({ preventScroll: true });
      return;
    }

    if (event.target.closest('[data-clear]')) {
      lines().forEach((p) => setQty(p.id, 0, { announce: false }));
      live.textContent = 'Korpa je ispražnjena.';
      $('#cart-title').focus({ preventScroll: true });
    }
  });

  // Stepper nestaje, pa fokus prelazi na najbliži smisleni element.
  function focusAfterRemoval(host) {
    const target = host.matches('[data-product]') ? $('[data-add]', host) : $('#cart-title');
    target.focus({ preventScroll: true });
  }

  document.addEventListener('input', (event) => {
    if (event.target.matches('[data-qty]')) {
      event.target.value = event.target.value.replace(/\D/g, '');
    }
  });

  document.addEventListener('change', (event) => {
    if (event.target.matches('[data-qty]')) {
      const host = hostOf(event.target);
      const next = Number.parseInt(event.target.value, 10) || 0;
      setQty(idOf(host), next);
      if (next === 0) focusAfterRemoval(host);
    }
  });

  /* ---------- Traka na telefonu se krije dok su forma i korpa na ekranu ---------- */

  if ('IntersectionObserver' in window) {
    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
      });
      bar.classList.toggle('is-covered', visible.size > 0);
    }, { rootMargin: '0px 0px -25% 0px' });
    $$('[data-checkout]').forEach((el) => observer.observe(el));
  }

  /* ---------- Forma ---------- */

  const REQUIRED = ['ime', 'telefon', 'adresa', 'datum', 'vrijeme'];
  const pad2 = (n) => String(n).padStart(2, '0');

  const isoDate = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const localToday = () => isoDate(new Date());

  // Danas, a poslije zadnjeg termina sutra, jer se današnja dostava više ne može obaviti.
  function defaultDate() {
    const date = new Date();
    if (date.getHours() >= deliveryHours.to - 1) date.setDate(date.getDate() + 1);
    return isoDate(date);
  }

  // Sat koji je danas već prošao ne može biti vrijeme dostave.
  const isPast = (hour) => form.elements.datum.value === localToday() && hour <= new Date().getHours();

  const { createDatePicker, createHourSelect } = window.FarmaPickers;

  const datePicker = createDatePicker($('[data-date-picker]'), {
    min: localToday,
    format(iso) {
      const text = formatDate(iso);
      return text[0].toUpperCase() + text.slice(1);
    },
  });

  const hours = [];
  for (let h = deliveryHours.from; h <= deliveryHours.to; h += 1) hours.push(h);

  const hourTo = createHourSelect($('[data-hour-to]'), {
    hours,
    isDisabled: (hour) => hour <= (Number(form.elements.vrijemeOd.value) || deliveryHours.from) || isPast(hour),
  });

  const hourFrom = createHourSelect($('[data-hour-from]'), {
    hours,
    isDisabled: (hour) => hour === deliveryHours.to || isPast(hour),
    onChange(hour) {
      if (Number(form.elements.vrijemeDo.value) <= hour) hourTo.clear();
    },
  });

  const customer = store.get(STORE_CUSTOMER);
  if (customer) {
    ['ime', 'telefon', 'adresa', 'naselje'].forEach((name) => {
      if (typeof customer[name] === 'string') form.elements[name].value = customer[name];
    });
  }

  const clean = (name) => form.elements[name].value.replace(/\s+/g, ' ').trim();

  function validateField(name) {
    switch (name) {
      case 'ime':
        return clean('ime').length >= 2 ? '' : 'Unesite ime i prezime';
      case 'telefon': {
        const phone = clean('telefon');
        if (!phone) return 'Unesite broj telefona';
        return /^[+0-9 ()\-/]+$/.test(phone) && phone.replace(/\D/g, '').length >= 6 ? '' : 'Neispravan broj';
      }
      case 'adresa':
        return clean('adresa').length >= 5 ? '' : 'Unesite kućnu adresu';
      case 'datum': {
        const value = form.elements.datum.value;
        if (!value) return 'Odaberite datum dostave';
        return value >= localToday() ? '' : 'Datum dostave ne može biti u prošlosti';
      }
      case 'vrijeme': {
        const from = form.elements.vrijemeOd.value;
        const to = form.elements.vrijemeDo.value;
        if (!from || !to) return 'Odaberite vrijeme dostave';
        if (isPast(Number(from))) return 'Odabrani sat je danas već prošao';
        return Number(to) > Number(from) ? '' : 'Krajnji sat mora biti veći od početnog';
      }
      default:
        return '';
    }
  }

  function showFieldError(name, message) {
    const field = $(`[data-field="${name}"]`);
    field.classList.toggle('is-invalid', Boolean(message));
    $(`#err-${name}`).textContent = message;
    $$('input:not([type="hidden"]), .picker-btn', field).forEach((control) => {
      if (message) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    });
  }

  function isReady() {
    return lines().length > 0 && REQUIRED.every((name) => !validateField(name));
  }

  // Datum je popunjen unaprijed, pa se ne računa kao da je kupac već nešto unio.
  const isUntouched = () => $$('input:not(#datum)', form).every((control) => !control.value);

  form.addEventListener('focusout', (event) => {
    const field = event.target.closest('[data-field]');
    if (!field || field.contains(event.relatedTarget)) return;
    const name = field.dataset.field;
    const touched = event.target.value !== '' || field.classList.contains('is-invalid');
    if (touched) showFieldError(name, validateField(name));
  });

  function onFormChange(event) {
    if (event.target.name === 'datum') {
      const { vrijemeOd, vrijemeDo } = form.elements;
      if (vrijemeOd.value && isPast(Number(vrijemeOd.value))) hourFrom.clear();
      if (vrijemeDo.value && isPast(Number(vrijemeDo.value))) hourTo.clear();
    }
    const field = event.target.closest('[data-field]');
    if (field && field.classList.contains('is-invalid')) {
      showFieldError(field.dataset.field, validateField(field.dataset.field));
    }
    renderSend();
  }

  form.addEventListener('input', onFormChange);
  form.addEventListener('change', onFormChange);

  function showSendError(message) {
    sendError.textContent = message;
    sendError.hidden = false;
  }

  function hideSendError() {
    sendError.hidden = true;
  }

  function goToField(name) {
    const control = $(`[data-field="${name}"] input:not([type="hidden"]), [data-field="${name}"] .picker-btn`);
    control.focus({ preventScroll: true });
    control.closest('[data-field]').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
  }

  /* ---------- Poruka za WhatsApp ---------- */

  // Nazivi dana su ovdje jer preglednici nemaju uvijek bosanski jezik u Intl podacima.
  const WEEKDAYS = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];

  function formatDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${pad2(d)}.${pad2(m)}.${y}.`;
  }

  function buildMessage() {
    const out = ['*Nova narudžba, Eko farma "Jezerac"*', ''];

    lines().forEach((p) => out.push(`• ${p.name} (${p.desc}) × ${qtyOf(p.id)} = ${money(p.price * qtyOf(p.id))}`));
    out.push(`*Ukupno: ${money(total())}* (${eggCount()} jaja)`);
    out.push('Dostava besplatna, plaćanje pri preuzimanju.', '');

    out.push('*Podaci kupca*');
    out.push(`Ime: ${clean('ime')}`);
    out.push(`Telefon: ${clean('telefon')}`);
    out.push(`Adresa: ${[clean('adresa'), clean('naselje'), 'Travnik'].filter(Boolean).join(', ')}`);
    out.push(`Datum dostave: ${formatDate(form.elements.datum.value)}`);
    out.push(`Vrijeme dostave: ${pad2(form.elements.vrijemeOd.value)}:00 do ${pad2(form.elements.vrijemeDo.value)}:00`);
    const note = form.elements.napomena.value.trim();
    if (note) out.push(`Napomena: ${note}`);

    return out.join('\n');
  }

  const whatsappUrl = (text) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;

  function openExternal(url) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /* ---------- Slanje ---------- */

  const sentDialog = $('#sent-dialog');

  function resetOrder() {
    lines().forEach((p) => setQty(p.id, 0, { announce: false }));
    datePicker.set(defaultDate());
    hourFrom.clear();
    hourTo.clear();
    form.elements.napomena.value = '';
    renderSend();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (lines().length === 0) return;
    hideSendError();

    const invalid = REQUIRED.filter((name) => validateField(name));
    if (invalid.length) {
      // Prazna forma nije greška: kupac je tek stigao do ovog koraka.
      if (!isUntouched()) {
        REQUIRED.forEach((name) => showFieldError(name, validateField(name)));
        showSendError('Provjerite unesene podatke.');
      }
      goToField(invalid[0]);
      return;
    }

    const text = buildMessage();
    const url = whatsappUrl(text);

    store.set(STORE_CUSTOMER, {
      ime: clean('ime'),
      telefon: clean('telefon'),
      adresa: clean('adresa'),
      naselje: clean('naselje'),
    });

    $('[data-sent-wa]').href = url;
    const subject = `Nova narudžba (${eggCount()} jaja, ${money(total())})`;
    $('[data-sent-mail]').href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\*/g, ''))}`;

    // Korpa ostaje do "Nova narudžba", ali poslije osvježavanja stranice kreće se ispočetka.
    store.remove(STORE_CART);
    openExternal(url);
    sentDialog.showModal();
  });

  const { closeDialog } = window.FarmaUI;

  $('[data-sent-close]').addEventListener('click', () => closeDialog(sentDialog));

  $('[data-sent-new]').addEventListener('click', () => {
    resetOrder();
    closeDialog(sentDialog);
    window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  });

  sentDialog.addEventListener('click', (event) => {
    if (event.target === sentDialog) closeDialog(sentDialog);
  });

  /* ---------- Početno iscrtavanje ---------- */

  datePicker.set(defaultDate());
  products.forEach(renderCard);
  renderCart();
})();
