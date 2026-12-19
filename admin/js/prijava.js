/* Poruke za greške pri prijavi, na bosanskom. */
export function prijavaGreska(err) {
  const kod = err?.code || '';
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(kod)) return 'E-mail ili lozinka nisu tačni.';
  if (kod === 'auth/too-many-requests') return 'Previše pokušaja. Sačekajte malo pa probajte ponovo.';
  if (kod === 'auth/network-request-failed') return 'Nema interneta.';
  return 'Prijava nije uspjela.';
}
