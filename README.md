# Eko farma "Jezerac"

Web stranica i mini webshop za Eko farmu "Jezerac" iz Velike Bukovice kod Travnika.
Kupac odabere školjke i unese podatke, a stranica otvori WhatsApp s gotovom porukom za farmu.

Čisti HTML, CSS i JavaScript: nema instalacije ni koraka izgradnje na serveru.

Izradio [Avision Digital](https://avision.digital/).

## Pokretanje

Pokrenuti lokalni server u ovoj mapi (linkovi na početnu vode na `./`, pa direktno otvaranje datoteke nije dovoljno):

```bash
python -m http.server 4173
```

## Izmjene koje se najčešće rade

Kad je Firebase podešen, ovo vlasnik mijenja sam u adminu (vidi [Admin i CRM](#admin-i-crm)), a vrijednosti iz admina imaju prednost pri objavi. Bez admina, sve je u [`js/config.js`](js/config.js):

| Šta | Polje |
| --- | --- |
| Adresa stranice (domena) | `siteUrl` |
| Broj na koji stižu narudžbe | `whatsapp` (međunarodni format, bez `+` i razmaka) |
| Cijene i školjke | `products` |
| Sati u polju za dostavu | `deliveryHours` |

Nakon izmjene cijena, školjki ili domene pokrenuti:

```bash
node scripts/prerender.js
```

Skripta upisuje kartice školjki u `webshop.html` (da ih pretraživači vide bez JavaScripta), JSON-LD podatke o farmi i cijenama, canonical i Open Graph adrese, te pravi `robots.txt` i `sitemap.xml`. Ako se zaboravi, kupci i dalje vide tačne cijene iz `config.js`, ali pretraživači vide stare.

## Admin i CRM

Dugme **Admin** u podnožju svih stranica vodi na `/admin/` (isto: `ekofarmajezerac.com/admin/`). Prijava je jednim nalogom vlasnika.

**Admin** (`admin/index.html`) uređuje stranicu: školjke i cijene, WhatsApp broj za narudžbe, sate dostave, tekstove (naslov, o nama, pokretna traka), kontakt i fotografije (naslovna, dvije u "O nama" i 14 u galeriji). Sve se sprema samo u Firestore; na stranici se pojavi tek kad vlasnik pritisne **Objavi na stranici**. Prije objave admin provjeri da ništa nije prazno ili neispravno.

**CRM** (`admin/crm.html`, dugme u adminu) zamjenjuje Access bazu `financijsko farma bukovica.mdb`, i to samo dio "Troškovi", jer robno poslovanje vlasnik ne koristi:

- tab **Finansije** je ista tabela kao forma `troskovi` u Accessu: iste kolone i redoslijed, upis direktno u red, novi red na dnu; padajuće liste za opis, vrstu, konto, dobavljača i način isplate dopunjavaju unos kao u Accessu (klik na polje otvori cijelu listu), a klik na datum otvori kalendar (datum se može i upisati)
- kolona **Vrsta** je polje `pr` iz Accessa: pb i pbd se prikazuju kao Prihod, rb i rbd kao Rashod; stare oznake ostaju u bazi, a kad se vrsta promijeni u CRM-u, upiše se pb ili rb
- ispod naslova svake kolone je padajući filter: datum (brzi izbor perioda, od-do upisom ili klikom u kalendaru), tekst (kvačice na vrijednostima ili pretraga, radi i `*` i `?` kao u Accessu), brojevi (veće od 0, jednako 0, manje od 0, od-do)
- kolona **Nije plaćeno** je kao u Accessu: iznos minus plaćeno u tom redu (isporuka 108, a red s naknadnom uplatom -108)
- **uplate unaprijed** (`admin/js/podmirenje.js`): filter **Nije plaćeno → Veće od 0** pokazuje samo stvarne dugove. Višak iz reda gdje je plaćeno više od iznosa (npr. predračun: cijena 0, a u "Plaćeno" uplata) odbija se od neplaćenih stavki istog kupca ili dobavljača, od najstarije; uz taj filter kolona i zbir pokazuju ostatak duga (narandžasto kad je stavka dijelom plaćena, klik pokaže čime). Isto računa i cijeli Pregled (Po kontima, **Dugovanja kupaca**, **Dugovanja prema dobavljačima**). Podaci u bazi se ne mijenjaju
- dno tabele: kalkulator, broj stavki i zbirovi (Ukupan iznos, Plaćeno, Nije plaćeno, Iz prihoda, Hujdur, Fulurija) kao obojene kartice. Kartice su šire od kolona, ali strelica svake pokazuje na njenu kolonu: red sa zbirovima ima isti raspored kolona kao tabela i zalijepljen je za dno, pa se na mobitelu pomjera u stranu zajedno s kolonama. Miš na kartici istakne cijelu kolonu. Kad je filter uključen, **Analitika za ovo** i **Poništi filtere** su na računaru u zaglavlju, a na mobitelu uz broj stavki
- na listi faktura je zbir (broj faktura, broj fiskalizovanih i iznos za prikazani izbor) stalno na dnu ekrana, a fakture se skrolaju iznad njega
- dugme s lupom na kraju svakog reda u listi faktura otvara dokument, isti kakav izlazi na papir, s dugmetom **Štampaj** (kao u Accessu)
- dugme s olovkom je Accessov "Ispravak fakture": pita, pa otključa i fakturu s fiskalnim brojem; klik na ostatak reda fakturu samo otvara. Ako se ispravkom promijeni iznos, faktura to pokaže, a reklamirani račun ne ide na kasu dok se stavke ne vrate
- cijena stavke i artikla prima proizvoljno mnogo decimala i sve se vide; na papiru su 2, kao u Accessu, a i kasa prima samo 2 (odsiječe ih)
- štampana faktura je ista kao izvještaj **Faktura_bez_pdv** iz Accessa (`admin/js/faktura-stampa.js`, pozadina `admin/img/faktura-obrazac.png`): logo, telefon, banka i ID broj su dio pozadine; dok nema fiskalnog broja piše "Predračun broj", kao u Accessu
- na kasu se šalje kao iz Accessa: datoteka `.xml` u `C:\tremol\in`, odgovor iz `C:\tremol\ok` (`admin/js/tring.js`). Chrome za svaku `.xml` pita da li je sačuvati; to se ne može isključiti na stranici, a na "ne" račun se ne šalje
- na mobitelu: gore logo, Admin i Odjava, red ispod tabovi Finansije, Fakture, Pregled i Kopija
- kretanje kao u tabeli: Tab/Enter sljedeće polje, strelice gore-dole, Esc vraća vrijednost polja; brisanje reda: klik na sivu kolonu lijevo (ili desni klik na red) pa **Obriši red**
- u svim ostalim poljima (Fakture, Pregled, Admin) strelice vode na susjedno polje; otvorena lista strelicama bira stavku, a zatvorena se otvara klikom na strelicu desno, F4 ili Alt + strelica dole (`admin/js/polja.js`, `izbor.js`)
- svaka izmjena se odmah sprema
- tab **Pregled**: period (dugmad Danas, Ovaj mjesec, Prošli mjesec, Ova godina, Prošla godina, Sve, ili Od / Do upisom ili u kalendaru) i proizvoljno mnogo filtera po bilo kojoj koloni (**+ Dodaj filter**, isti meni kao u tabeli; filteri ostaju zapamćeni na tom uređaju), a za stavke koje prođu filtere: prihodi, rashodi, razlika, nenaplaćeno od kupaca, neplaćeno dobavljačima, prodana jaja ili količina, graf po mjesecima, izvještaj po kontima (kao "Pregled troškova" u Accessu, a "Nije plaćeno" je stvarni dug), po opisu, način isplate, odakle su plaćeni rashodi, najveći kupci i dobavljači; i za štampu
- dugme dolje desno (u Finansijama u dnu tabele) otvara kalkulator (naslov Kalkulator), isti kao standardni Windows kalkulator (isti raspored i ponašanje: memorija MC/MR/M+/M−/MS, historija, %, ¹/ₓ, x², ²√x, +/−, ponovljeno =); tastatura radi dok je kalkulator otvoren (cifre, + − * /, Enter, Backspace, Esc = C, Delete = CE, Ctrl+C kopira rezultat, Ctrl+V lijepi broj)

### Prelazak s Accessa

Na dan prelaska, na računaru gdje je baza (treba Microsoft Access ili Access Database Engine):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\access-izvoz.ps1 -Baza "C:\put\do\financijsko farma bukovica.mdb" -Izlaz "$env:USERPROFILE\Desktop\troskovi.json"
```

Zatim u CRM-u, tab **Kopija**, dugme **Vrati iz kopije** i odabrati tu datoteku. Prije upisa CRM pokaže broj redova i zbirove, isti kao u podnožju forme u Accessu. Datoteka sadrži podatke kupaca: ne stavljati je u repo i obrisati je nakon uvoza. Prelazak je urađen 19.12.2026 (4.737 redova, do 18.12.26); od tada se troškovi upisuju samo u CRM.

**Fakture** su u drugoj bazi (`Fakture.mdb`). `scripts/fakture-izvoz.ps1` je pročita, a `scripts/fakture-uvoz.js` pretvori u oblik za CRM i ispiše broj i zbir po godinama:

```
powershell -ExecutionPolicy Bypass -File scripts\fakture-izvoz.ps1 -Baza "C:\put\do\Fakture.mdb" -Izlaz "C:\privremeno\fakture-access.json"
node scripts/fakture-uvoz.js C:\privremeno\fakture-access.json C:\privremeno\fakture-crm.json
```

Upisuje ih `uveziFakture` iz `admin/js/podaci.js` (nema dugmeta, radi se jednom). Id-evi su iz Accessa, pa ponovljen uvoz doda samo nove fakture i ne pravi duplikate. Datoteke sadrže podatke kupaca: ne idu u repozitorij i brišu se poslije uvoza.

### Rezervna kopija CRM-a

Firebase na besplatnom planu ne pravi automatske kopije, zato u CRM-u postoji tab **Kopija** (`admin/js/kopija-tab.js`, čitanje i provjera datoteke u `admin/js/kopija.js`):

- **Preuzmi kopiju** (i podsjetnik na vrhu Finansija, kad je zadnja kopija starija od 7 dana ili je napravljena prije faktura) spremi `crm-kopija-<datum>-<vrijeme>.json`: sve finansije, fakture, kupci, artikli i postavke faktura, s brojem i zbirom. U Chromeu i Edgeu na računaru ide u izabrani folder, inače u Preuzimanja. Vrijeme zadnje kopije je u `troskovi/_meta`, pa podsjetnik važi za sve uređaje.
- **Finansije za Excel**: ista tabela kao u CRM-u (CSV, tačka-zarez, decimalni zarez, UTF-8), s redom Ukupno; otvara se i bez stranice.
- **Vrati iz kopije**: datoteka se prvo provjeri (svaki red i faktura, isti broj i zbirovi kao kad je napravljena, inače se odbije), pa potvrda, pa se spremi `crm-prije-vracanja-….json`, i tek onda upis. Finansije se zamijene u cijelosti. Kod faktura se upiše samo ono što nedostaje ili je drugačije: novije fakture ostaju, a faktura koja je poslije kopije fiskalizovana se nikad ne vraća na staro, da se ne bi fiskalizovala dvaput. Poslije vraćanja se CRM sam ponovo učita. Stare kopije (samo finansije) i izvoz iz Accessa i dalje rade.

Kopije čuvati i van računara (USB, e-mail). Za automatske dnevne kopije u samom Firebaseu treba plan Blaze (Firestore, Disaster recovery).

### Podešavanje Firebasea (jednom)

1. Na https://console.firebase.google.com napraviti projekat (Analytics nije potreban).
2. **Authentication**: uključiti **Email/Password**, dodati korisnika vlasnika (e-mail i lozinku bira vlasnik), u **Settings, User actions** isključiti **Enable create (sign-up)**, a u **Password policy** tražiti bar 12 znakova.
3. **Firestore Database**: napraviti bazu (lokacija `eur3` ili `europe-west`), u **Rules** zalijepiti cijeli `firestore.rules` (u njemu je UID vlasnika) i kliknuti **Publish**.
4. **Project settings, Your apps**: dodati Web app i njenu konfiguraciju, plus UID vlasnika, upisati u `admin/js/firebase-config.js`. Ovo nisu tajni podaci, podatke štite pravila.
5. Na Vercelu: **Settings, Git, Deploy Hooks** napraviti hook za granu `main`, a njegovu adresu dodati u **Settings, Environment Variables** kao `DEPLOY_HOOK_URL`. Ovu adresu ne objavljivati.

Sve staje u besplatni Firebase plan: troškovi su grupisani po mjesecima, pa je učitavanje cijelog CRM-a oko 40 čitanja, a fotografije su spremljene kao WebP u Firestoreu (Storage traži plaćeni plan).

Bez Firebase konfiguracije admin i CRM rade samo na `localhost` u probnom načinu, s podacima u pregledniku.

### Kako radi objava

`vercel.json` pokreće `node scripts/build.js`, koji kopira stranicu u `dist/`, iz Firestorea preuzme sadržaj iz admina (javno čitanje), upiše ga u `js/config.js` i HTML (elementi označeni s `data-uredi`, `data-telefon`, `data-email`, `data-facebook`), politiku privatnosti upiše između oznaka `politika:start` i `politika:end`, fotografije snimi pod novim imenom u `assets/img/admin/` i pokrene `scripts/prerender.js` nad `dist/`. Ako je nešto neispravno, izgradnja stane i ostaje prethodna verzija stranice.

Dugme Objavi zove `api/objavi.js`, koji provjeri Firebase prijavu vlasnika pa pozove deploy hook. Prije toga admin upiše objavljenu verziju u `sadrzaj/objava`, a izgradnja čita samo nju (radna verzija `sadrzaj/stranica` nije javna). Zato i izgradnja pokrenuta pushom na GitHub objavljuje samo ono što je vlasnik objavio, a ne nedovršene izmjene iz admina.

Lokalna proba izgradnje: `node scripts/build.js`, a s probnim sadržajem `node scripts/build.js --sadrzaj proba.json` (`{ "sadrzaj": …, "fotografije": [...] }`).

## SEO

- Naslov, opis, canonical, robots, Open Graph i Twitter oznake su u `<head>` obje stranice.
- Podaci o farmi (adresa, telefoni, područje dostave, način plaćanja, cijene) su u JSON-LD bloku između oznaka `json-ld:start` i `json-ld:end`. Ne mijenjati ih ručno, nego kroz `scripts/prerender.js`.
- `vercel.json` preusmjerava `/index.html` na `/` i postavlja keširanje za slike i fontove.
- Fontovi (Quicksand i Nunito, licenca SIL OFL u `assets/fonts`) su na samoj stranici, bez učitavanja s Google Fonts.
- Slika za dijeljenje (`assets/img/og.jpg`) je prvi ekran početne. Kad se promijeni, povećati `?v=` u `OG_IMAGE` u `scripts/prerender.js` i pokrenuti skriptu, da je Facebook i WhatsApp preuzmu ponovo.

## Sigurnost

`vercel.json` šalje sigurnosna zaglavlja za sve stranice: Content-Security-Policy (skripte, stilovi, fontovi i slike samo sa stranice, mapa samo s Googlea, bez ugrađivanja stranice u tuđi okvir), X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy i Cross-Origin-Opener-Policy.

Admin i CRM (`/admin`) imaju svoj Content-Security-Policy, koji dodatno dozvoljava samo Firebase skripte iz foldera `www.gstatic.com/firebasejs/12.4.0/` i veze prema Firestoreu i Firebase prijavi; javne stranice to ne dozvoljavaju. Kad se mijenja verzija Firebasea, promijeniti je i u `admin/js/podaci.js` i u `vercel.json`. Admin nije u pretraživačima (`noindex`; u `robots.txt` namjerno nije zabranjen, jer Google tada ne bi vidio `noindex`).

Prijava i odjava (`admin/js/sesija.js`): bez kvačice **Ostani prijavljen na ovom uređaju** prijava važi dok je tab otvoren i najviše 30 minuta bez rada, a s kvačicom dok se CRM ili admin ne otvori 14 dana. Odjava briše lokalnu kopiju baze i filtere s imenima kupaca iz preglednika, i zatvara CRM u svim tabovima. Ako zadnje izmjene još nisu poslane (nema interneta), CRM prvo pita.

Pristup podacima čuvaju pravila `firestore.rules`: finansije, fakture i radna verzija sadržaja samo za vlasnikov UID, javno je samo ono što je objavljeno. Kad se promijene u repou, treba ih objaviti i u Firebase konzoli.

Novi vanjski sadržaj (skripta, font, iframe, analitika) neće raditi dok se njegova adresa ne doda u Content-Security-Policy.

## Struktura

```
favicon.ico        ikona preglednika, amblem iz logotipa farme (i favicon-32.png, favicon-192.png u assets/img)
index.html         početna: hero s kombijem koji vodi u webshop, o nama, pokretna traka, galerija, kontakt s mapom
webshop.html       webshop: kartice školjki, korpa, podaci za dostavu
privatnost.html    politika privatnosti (noindex); kad se jednom izmijeni u adminu, važi tekst iz admina (admin/js/politika.js)
404.html           stranica za nepostojeće adrese (noindex)
robots.txt         pravi ga scripts/prerender.js
sitemap.xml        pravi ga scripts/prerender.js
vercel.json        izgradnja (scripts/build.js -> dist/), sigurnosna zaglavlja, preusmjerenje /index.html na / i keširanje
firestore.rules    pravila za Firestore: CRM i radna verzija samo vlasniku, objavljeni sadržaj javno čitanje
admin/             admin (index.html) i CRM (crm.html), js/ i admin.css
api/objavi.js      Vercel funkcija za dugme Objavi
css/styles.css     izgled i animacije obje stranice, s fontovima
js/config.js       domena, školjke, cijene i kontakt
js/site.js         zaglavlje na skrolu, galerija, dijalozi, broj u korpi
js/pickers.js      iskočni meniji za datum i sat, na bosanskom
js/cards.js        HTML kartica školjki (koristi ga i shop.js i scripts/prerender.js)
js/shop.js         korpa, forma i poruka za WhatsApp
scripts/           build.js, prerender.js, access-izvoz.ps1, fakture-izvoz.ps1 i fakture-uvoz.js (ne objavljuju se, u dist/ idu samo javne datoteke)
assets/fonts/      Quicksand i Nunito, latinica i slova č, ć, đ, š, ž
assets/img/        logo, svijetli logo, logo studija, fotografije, ikone i slika za dijeljenje (og.jpg)
```

## Objavljivanje

Stranica se objavljuje na Vercelu iz grane `main` repozitorija [avision-digital/Eko-farma-Jezerac](https://github.com/avision-digital/Eko-farma-Jezerac). Adresa je https://ekofarmajezerac.com; `www` i `http` preusmjeravaju na nju.

Domena je registrovana kod Hostingera, a DNS vodi na Vercel.

Vercel pri svakoj objavi pokreće `scripts/build.js` i objavljuje mapu `dist/`. Admin pokreće objavu preko deploy hooka.

Za promjenu domene: promijeniti `siteUrl` u `js/config.js`, pokrenuti `node scripts/prerender.js` i objaviti.

## Fotografije

Sve fotografije je poslao vlasnik farme.

| Gdje | Datoteka |
| --- | --- |
| Hero | `assets/img/hero.webp` (položena, 4:3) |
| O nama, pravougaona slika | `assets/img/o-nama.webp` (uspravna, oko 4:5) |
| O nama, slika u obliku jajeta | `assets/img/o-nama-pile.webp` |
| Brda s farmom i kućama oko ceste u heroju | `assets/img/brda.svg`, a na telefonu `assets/img/brda-telefon.svg` |
| Galerija | `assets/img/galerija/`: original (do 1400 px) za pregled preko cijelog ekrana, te `-800` i `-480` verzije za sličice; jedan `button.g-item` po slici u `index.html` |
| Logo u zaglavlju | `assets/img/logo-320.webp` i `logo-svijetli-320.webp` (veći `logo.webp` je za JSON-LD) |
