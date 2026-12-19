/*
 * Javna konfiguracija Firebase projekta (Firebase konzola, Project settings, Your apps, Web app).
 * Ovo nisu tajni ključevi: podatke štite pravila u firestore.rules, koja dozvoljavaju pristup samo vlasniku.
 * Dok je projectId prazan, admin radi samo u probnom načinu na localhostu.
 */
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

// UID vlasnikovog naloga (Firebase konzola, Authentication, Users). Isti UID ide u firestore.rules.
export const vlasnikUid = '';
