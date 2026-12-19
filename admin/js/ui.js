/* Zajedničko za admin i CRM: poruka stanja u traci i dijalog za potvrdu. */
const $ = (s) => document.querySelector(s);

export function napraviStatus(el) {
  let timer = 0;
  return function status(tekst, greska = false, trajno = false) {
    clearTimeout(timer);
    el.textContent = tekst;
    el.classList.toggle('is-error', greska);
    if (tekst && !greska && !trajno && !tekst.endsWith('…')) timer = setTimeout(() => { el.textContent = ''; }, 2500);
  };
}

export function napraviPotvrdu() {
  const dialog = $('[data-confirm]');
  return function potvrdi(naslov, tekst, da = 'Da') {
    $('[data-confirm-title]').textContent = naslov;
    $('[data-confirm-text]').textContent = tekst;
    $('[data-confirm-yes]').textContent = da;
    dialog.showModal();
    $('[data-confirm-no]').focus();
    return new Promise((resolve) => {
      const kraj = (v) => { dialog.close(); resolve(v); };
      $('[data-confirm-yes]').onclick = () => kraj(true);
      $('[data-confirm-no]').onclick = () => kraj(false);
      dialog.oncancel = (e) => { e.preventDefault(); kraj(false); };
    });
  };
}
