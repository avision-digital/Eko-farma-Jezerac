/*
 * Javna konfiguracija Firebase projekta (Firebase konzola, Project settings, Your apps, Web app).
 * Ovo nisu tajni ključevi: podatke štite pravila u firestore.rules, koja dozvoljavaju pristup samo vlasniku.
 * Dok je projectId prazan, admin radi samo u probnom načinu na localhostu.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyCpiNiT0T0kkvHn8tZ2rkem1GHNDF6M4HE',
  authDomain: 'eko-farma-jezerac.firebaseapp.com',
  projectId: 'eko-farma-jezerac',
  storageBucket: 'eko-farma-jezerac.firebasestorage.app',
  messagingSenderId: '214561834939',
  appId: '1:214561834939:web:1b578c361c0242d672669e',
};

// UID vlasnikovog naloga (Firebase konzola, Authentication, Users). Isti UID je u firestore.rules.
export const vlasnikUid = 'QaxyYUzyhZMODHbP80l6q0MPgbZ2';
