# ORBIT, mijn persoonlijke beursterminal

Een webapp voor één gebruiker, over Amerikaanse aandelen en ETF's. De app houdt bij en laat zien. Hij kan
nergens orders plaatsen en geeft geen koop- of verkoopadvies.

## Stand van zaken

| Fase | Stand |
|---|---|
| 1. Basis | Klaar en live op Netlify |
| 2. Kern | Klaar. Koersen, zoeken en de eigen grafiek werken op de live site |
| 3. Nieuws en bedrijf | Klaar en getest met de echte bronnen |
| 4. Markt | Klaar en getest met de echte bronnen |
| 5. Diepgang | Klaar. Getest met de echte bronnen, ook de onderdelen met koershistorie. Alleen Wikipedia is nog niet getest |
| 6. Persoonlijk | Klaar. Portefeuille in dollar en euro met de dagkoers van de ECB, het effect van de dollar apart, verdeling en samenhang |
| 7. Wereldbol en afwerking | Klaar. Nieuws op de bol getest met de echte bron. Bekeken op een echte iPhone |
| 8. Eindcontrole | Tests, snelheid, toegankelijkheid en beveiliging gecontroleerd |
| 9. Nieuw uiterlijk en hulpmiddelen | Klaar. Zwart met wit, een tekenbalk naast de grafiek, posities, prognose en bandbreedte |
| 10. Extra onderzoek | Opties, schuld, jaarverslagen, leenbaarheid, bijgestelde verwachtingen en geld in het systeem. SEC en FRED getest met echte cijfers. De opties en leenbaarheid van Alpaca nog niet |
| 11. Opbouw en wereldbol | Klaar. Marktmonitor boven de grafiek, gegevens rechts, tabblad Live, aardbol met satellietbeelden en nieuws in kleur |
| 12. Functies van een Bloomberg-terminal | Macro, Fondsen, Overnames, Begrippen, tabblad Relaties, en grote blokken in het tabblad Live |
| 13. Cijferdatums | Cijferdatums komen nu uit het bericht van het bedrijf zelf |
| 14. Live nieuws en Kansen | Nieuws komt vanzelf binnen en werkt cijferdatums meteen bij. Nieuw scherm met aandelen die hard kunnen bewegen. De server start sneller |
| 15. Quant en logo's | Risico, mogelijke koersen, geteste regels, rangorde en paren. Logo's bij elk symbool |

Een scherm zonder aangesloten bron zegt dat ook. Er staan nergens verzonnen koersen of berichten.

## Hulpmiddelen in de grafiek

De tekenbalk staat links van de grafiek, op de telefoon eronder. Tik een tekening aan om hem te verslepen, aan een rondje
te trekken of te wissen.

- **Longpositie en shortpositie:** tik op de plek van je instap. ORBIT zet een stop op twee keer de gemiddelde
  beweging per candle en een doel op twee keer die afstand. Pas ze aan door te trekken of te typen. Op de kaart staan de
  verhouding tussen winst en verlies, het aantal aandelen bij je rekening en risico, en hoe het afliep.
- **"Hoe vaak lukte dit eerder?"** telt voor elke eerdere candle of het doel of de stop het eerst werd geraakt. Raakt één
  candle beide, dan telt dat als stop. Dit is het verleden en geen kans voor de toekomst. Kosten tellen niet mee.
- **Prognose:** teken zelf waar je de koers verwacht. De kaart telt hoe vaak zo'n beweging eerder voorkwam.
- **Bandbreedte** (onder Indicatoren): waar de koers in 68% en 95% van de eerdere gevallen bleef, tot 30 candles vooruit.
- Verder: trendlijn, straal, kanaal, Fibonacci, rechthoek, meten, VWAP vanaf een candle, magneet, Bollinger en log-schaal.

## Codes van een Bloomberg-terminal

Typ ze in de zoekbalk. Met "bij een aandeel" zet je het symbool ervoor, zoals `NVDA FA`.

| Code | Waar in ORBIT |
|---|---|
| `FLDS` | Begrippen |
| `FA`, `OWN`, `IP`, `SI`, `RMAP` | Bij een aandeel: Cijfers, Insiders en fondsen (twee keer), Short, Relaties |
| `MBTR`, `AQR` | Bij een aandeel: Live, met grote blokken en de minuten die de koers het meest bewogen |
| `HFS` | Fondsen |
| `MARB` | Overnames |
| `ECTR`, `CCRV`, `YAS`, `DEBT` | Macro |
| `KANSEN`, `QUANT`, `NVDA QUANT` | Eigen woorden van ORBIT, dus geen codes van Bloomberg |
| `AGENDA`, `SRCH`, `PORT`, `BMAP` | Agenda (bij Bloomberg `ECO`), Screener, Portefeuille, Wereld |

`ECO`, `IP`, `SI`, `FA` en `OWN` zijn ook symbolen van echte bedrijven. Los getypt openen ze dus dat bedrijf.
Niet mogelijk: `BI` (betaald onderzoek van Bloomberg zelf) en `MSG` (chat tussen klanten van Bloomberg).

## Op je eigen computer draaien

1. Installeer Node.js 22.18 of nieuwer via <https://nodejs.org>.
2. Open een terminal in de map `orbit`.
3. Typ `npm install`.
4. Typ `npm run wachtwoord` en kies een wachtwoord. Je krijgt twee regels terug.
5. Kopieer `.env.example` naar een nieuw bestand `.env` en zet die twee regels erin.
6. Typ `npm start` en open <http://localhost:8888>.

## Live zetten op Netlify

1. Maak een account op <https://app.netlify.com> en log in met GitHub.
2. Kies **Add new project** en daarna **Import an existing project**. Kies deze repository.
3. Kies bij **Branch to deploy** de branch met de app en vul bij **Base directory** `orbit` in. De rest staat al in `netlify.toml`.
4. Ga naar **Project configuration** en dan **Environment variables**. Voeg `ORBIT_PASSWORD_HASH` en
   `ORBIT_SESSION_SECRET` toe, met de waarden uit `npm run wachtwoord`. Vink aan dat ze geheim zijn.
5. Start een nieuwe deploy. Wijzigingen in environment variables werken pas na een nieuwe deploy.

Zo'n gekoppelde site werkt zichzelf daarna bij na elke wijziging in de gekozen branch. De huidige live site
(`orbit-terminal-7k3q`) is niet aan GitHub gekoppeld: Claude heeft hem geüpload, dus elke nieuwe versie moet opnieuw
geüpload worden.

**Op je iPhone:** open de site in Safari, tik op Deel en kies **Zet op beginscherm**.

## Sleutels aanvragen

Alle sleutels zijn gratis. Zet ze nooit in een bestand dat naar GitHub gaat.

**Finnhub** (live koersen, namen, nieuws en cijfers)

1. Ga naar <https://finnhub.io/register> en maak een account.
2. Kopieer je **API key** van het dashboard.
3. Zet hem in Netlify als `FINNHUB_API_KEY`.

**Alpaca** (koershistorie voor de grafiek)

1. Ga naar <https://alpaca.markets> en maak een account. Een oefenaccount (*Paper Trading*) is genoeg; je hoeft
   geen geld te storten.
2. Kies in het oefenaccount **API Keys** en maak een sleutel. Je krijgt een *Key ID* en een *Secret Key*. De tweede
   zie je maar één keer.
3. Zet ze in Netlify als `ALPACA_API_KEY_ID` en `ALPACA_API_SECRET_KEY`.

**SEC** (jaar- en kwartaalcijfers, bestuurders en fondsen)

De Amerikaanse toezichthouder vraagt geen sleutel, wel een contactadres. Zet een e-mailadres in Netlify als
`SEC_CONTACT`. Het gaat met elk verzoek mee naar sec.gov, en nergens anders heen.

Start daarna een nieuwe deploy en kies in de app **Instellingen** en **Verbindingen testen**.

## Beveiliging

- Het wachtwoord staat alleen als scrypt-hash op de server.
- De sessie is een ondertekende cookie (`HttpOnly`, `Secure`, `SameSite=Strict`) van 14 dagen. Een nieuw
  wachtwoord maakt alle oude sessies ongeldig.
- Na 5 mislukte pogingen in een kwartier wordt een adres geblokkeerd. Netlify begrenst ook het aantal per minuut.
- Elke functie behalve inloggen weigert verzoeken zonder sessie. Alles behalve inloggen loopt via één
  functie (`api`), want elke losse functie moet apart opstarten. Een test controleert de weigering voor elk bestand in
  `netlify/functions` en `server/routes`, dus ook voor nieuwe. Alleen `daily-log` en `warm`
  hebben geen sessie: Netlify start die zelf en ze hebben geen adres.
- **De sleutel van Finnhub komt in je browser.** De live verbinding van Finnhub accepteert de sleutel alleen in het
  adres, dus je browser moet hem kennen. Je krijgt hem alleen na inloggen, en hij blijft alleen in het geheugen.
  Wie op jouw ingelogde apparaat meekijkt, kan hem zien. De sleutel geeft alleen toegang tot koersen, en je kunt hem
  bij Finnhub vervangen. De sleutels van Alpaca verlaten de server nooit.
- De Content Security Policy in `netlify.toml` staat alleen eigen bestanden toe. Nieuwe bronnen komen er één voor één bij.
- **De widgets van TradingView** draaien op een aparte pagina in een kader. De heatmap en de economische kalender kunnen
  niet bij de app. De Pro-grafiek, de screener, de hotlists en de bedrijfscijfers blijven leeg zonder toegang tot hun
  eigen opslag. Daardoor kan het script van TradingView daar technisch ook bij de app. Dat script laadt alleen zolang
  je zo'n onderdeel open hebt. Vertrouw je dat niet, gebruik die onderdelen dan niet.
- Tekst uit nieuwsbronnen wordt nooit als opmaak ingevoegd, en alleen `https`-links zijn aan te klikken.
- Een kopie van je gegevens staat op je apparaat, zodat de app snel start. Uitloggen wist die kopie.

## Synchronisatie

Lijsten, transacties, alerts, notities en indeling staan in Netlify Blobs. Wijzig je op twee apparaten
verschillende dingen, dan blijven beide wijzigingen bewaard. Wijzig je op beide hetzelfde onderdeel, dan wint
het apparaat dat als laatste opslaat.

## Bekende beperkingen

- De gratis sleutel van Finnhub staat één live verbinding tegelijk toe. Is de app op je laptop én je telefoon open,
  dan krijgt één van de twee geen live koersen. Die vraagt de koersen dan steeds opnieuw op. Een telefoon die 20
  seconden niet in beeld is, geeft de verbinding terug.
- Komt er 30 seconden niets binnen terwijl de beurs open is, dan staat er "Live is stil" en vraagt ORBIT de koersen zelf op.
- Er zijn hooguit 50 live aandelen tegelijk. Wat op het scherm staat, gaat voor.
- De grafiek gebruikt data van alle beurzen tot 15 minuten geleden. Het laatste stuk komt van één beurs (IEX), dus het
  volume is daar te laag. De grafiek zegt dat met `IEX-SCHATTING`.
- De grafiek laadt oudere koersen bij als je naar links schuift of uitzoomt, tot 2016 of 60.000 candles per tijdvak.
- TradingView is vertraagd (meestal 15 minuten) en in het Engels: de widgets negeren de taal Nederlands. De Pro-grafiek
  onthoudt je tekeningen niet.
- Koersdoelen staan alleen in de grafiek en op de site van TradingView. Losse doelen per bank vragen een betaalde bron.
- Cijfers van de SEC: het vierde kwartaal is berekend als jaar min drie kwartalen. Buitenlandse bedrijven leveren vaak
  alleen jaarcijfers, ETF's meestal niets.
- Fondsen (Form 13F) staan als bestand in de app, omdat de SEC ze per kwartaal in één groot pakket geeft. Ze komen tot 45
  dagen na het kwartaal binnen. Elk kwartaal bijwerken:
  1. Download de nieuwste twee pakketten van <https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets>.
  2. Dit werkt ook het scherm Fondsen bij (de lijst met fondsen en welk symbool bij welk nummer hoort).
     Draai `node scripts/update-holders.mts <nieuwste.zip> <vorige.zip> <symbolen.json>`. Bovenin het script staat hoe je
     aan de lijst met symbolen komt.
- Scherm Fondsen: de posities zelf komen per fonds direct van de SEC. Shortposities, obligaties en aandelen buiten de VS
  hoeven fondsen niet te melden.
- Overnames: ORBIT leest het bod uit de tekst van het SEC-document. Dat kan fout gaan, dus het document staat erbij. Een bod
  komt pas in de lijst als dat document er is, vaak enkele weken na het nieuws.
- Grote blokken: gezocht in de 12 drukste minuten van de laatste beursdag, minstens 15 minuten oud. Er staat niet bij of er
  gekocht of verkocht werd.
- Termijncurves: futures zijn niet gratis. ORBIT vergelijkt een fonds in de eerstvolgende maand met een fonds dat over
  twaalf maanden spreidt.
- Staatsschuld: per groep schuldeisers, niet per land. De site met cijfers per land is hier niet bereikbaar.
- Trage cijfers (economie, jaarcijfers, fondsen) blijven tot drie dagen op je apparaat bewaard, zodat schermen meteen openen.
  Koersen en gegevens van je portefeuille horen daar niet bij, en uitloggen wist alles.
- Politici: alleen het Huis van Afgevaardigden. De Senaat geeft zijn meldingen pas na het accepteren van voorwaarden,
  dus die ontbreekt. Meldingen op papier zijn niet te lezen.
- Bezoeken aan Wikipedia: tijdens het bouwen weigerde Wikipedia de verzoeken, omdat er te veel van hetzelfde adres kwamen.
  Of het op Netlify werkt, blijkt daar pas. Zo niet, dan staat de reden in het tabblad Waarom.
- **Live nieuws:** ORBIT vraagt elke 20 seconden wat er nieuw is. Is New York dicht, dan elke minuut, en op de achtergrond elke 3
  minuten. Bronnen: Alpaca (Benzinga), Finnhub, NOS en de meldingen die bedrijven net bij de SEC inleverden. Gaat het over
  cijfers van een aandeel uit je lijsten, dan krijg je een melding en worden datum en cijfers opnieuw opgehaald, ook na 5 en
  30 minuten. De bron zelf kan later zijn dan het nieuws. Het schema kost ongeveer 200 verzoeken per uur.
- **Quant:** alles is berekend uit de dagkoersen van Alpaca, zonder dividend. De mogelijke koersen zijn een berekening met
  willekeurige oude dagen, geen voorspelling. De geteste regels handelen pas bij de opening na het signaal, met kosten.
  Een regel die bij één aandeel werkte, kan toeval zijn.
- **Logo's:** komen van Finnhub. De server maakt ze klein en bewaart ze 90 dagen. Fondsen hebben geen logo en krijgen een letter.
- **Kansen:** toont waar veel beweging in zit, niet welke kant het op gaat. Sterke stijgingen en dalingen komen ongeveer even
  vaak voor. In het eigen onderzoek (`equity-research/reports/research/EINDRAPPORT_2026-10-10.md`) verdiende geen enkele
  selectie aantoonbaar geld na kosten. ORBIT schrijft elke lijst na sluiting op en telt vijf beursdagen later hoe hij afliep.
- **Gratis pakket van Netlify:** 300 punten per maand voor alles samen. Een nieuwe versie live zetten kost er volgens Netlify 15.
  Zijn ze op, dan kan de site tot de volgende maand stil liggen. Zet daarom wijzigingen gebundeld live.
- **Grafiek op de telefoon:** begint met alleen koers en volume. EMA, VWAP, RSI en de rest zet je aan bij Indicatoren of VWAP. De
  telefoon onthoudt dat zelf en verandert niets aan je laptop.
- **Cijferdatums:** staat de datum in een bericht van het bedrijf, dan zie je "Bevestigd" of "Volgens" met de bron. Anders
  staat er "Geschat", want de kalender van Finnhub gokt soms. Bij je eigen aandelen toont ORBIT de gok pas als het nieuws is
  doorzocht. Van de grootste andere bedrijven zoekt de server elke vier uur een paar datums op. Het nieuws toont eerst alleen de laatste dagen.
- Wereldnieuws komt van GDELT: Engelstalige sites uit de hele wereld, elke 15 minuten nieuw, hooguit 500 berichten van de laatste
  24 uur. ORBIT houdt berichten over geld, handel, energie en oorlog over en laat reclame weg. Een computer kiest het onderwerp en
  de plaats, dus dat gaat soms mis. "12 sites" betekent dat zoveel sites dezelfde kop brachten.
- De beelden van de aarde zijn van NASA (Blue Marble en Black Marble, vrij van rechten), uit het pakket three-globe (MIT). De
  lichtgrens is die van dit moment. Wolken staan er niet op, want daar is geen actuele bron voor. Zonder WebGL komt er een gewone kaart.
- Tabblad Live: transacties komen van Finnhub en tellen vanaf het openen van het tabblad. Een orderboek is niet gratis.
- Euro's: de ECB geeft één koers per werkdag, rond 16:00. Je bank rekent vaak een iets andere koers. Vul die zelf in als je
  precies wilt rekenen.
- Opties: de gratis prijzen van Alpaca ("indicative") zijn vertraagd en wijken iets af van de beurs. De verwachte beweging is
  één standaardafwijking, berekend uit de beweeglijkheid van opties rond de koers. Dat is geen voorspelling.
- Bijgestelde verwachtingen en oude optiewaarden geeft geen gratis bron. ORBIT noteert ze daarom zelf, elke beursdag na sluiting
  (`netlify/functions/daily-log.mts`), voor hooguit 48 aandelen uit je lijsten en portefeuille. De reeks begint dus bij nul.
- Jaarverslagen: ORBIT vergelijkt de zinnen over risico's op dezelfde woorden. Klanten, leveranciers en concurrenten zijn
  ingedeeld op de woorden in de zin, dus dat gaat soms mis. De zin staat er altijd bij.
- Obligaties: koersen en kredietklassen per bedrijf zijn alleen betaald te krijgen. ORBIT toont de schuld, de rente en de
  aflossing uit de SEC-verslagen, en de gemiddelde opslag per klasse van FRED.
- Aandelen lenen: de rente die je betaalt om short te gaan is alleen betaald te krijgen. ORBIT toont of Alpaca het aandeel
  makkelijk uitleent, en de niet geleverde aandelen van de SEC (twee tot vier weken oud).
- Geld in het systeem: balans van de centrale bank min de kas van de overheid min wat er 's nachts wordt geparkeerd. Een ruwe maat.
- Shortvolume telt alleen handel buiten de beurzen om, die aan FINRA is gemeld.
- De radar kijkt naar hooguit 48 aandelen uit je portefeuille en lijsten. De eerste keer lezen bij de SEC duurt ongeveer een
  halve minuut.
- Namen en zoekresultaten worden één keer per week ververst.
- Alerts werken alleen zolang de app open is.
- Feestdagen worden berekend. Eenmalige sluitingen, zoals een dag van rouw, staan er niet in.
  - New York is vergeleken met de gepubliceerde kalender van 2026 tot en met 2028.
  - De maanfeestdagen van Hongkong staan als lijst in `src/lib/holidays.ts` en moeten elk jaar worden aangevuld.
    16 september 2027 is nog niet bij een officiële bron bevestigd.
  - De korte dagen in Londen en de sluitingstijd van 14:05 in Amsterdam komen van niet-officiële sites.
- De nachthandel van Nasdaq en NYSE Arca (sinds 6 december 2026) staat in de klok. Dat nachthandel vervalt
  voor een feestdag is een aanname.

## Voor wie de code leest

`npm run typecheck`, `npm test` en `npm run build && npm run e2e` moeten slagen. De naam van de app staat in
`src/config/brand.ts`. `npm run server` en `npm run dev` samen geven een ontwikkelversie die direct bijwerkt.
