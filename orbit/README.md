# ORBIT, mijn persoonlijke beursterminal

Een webapp voor één gebruiker, over Amerikaanse aandelen en ETF's. De app houdt bij en laat zien. Hij kan
nergens orders plaatsen en geeft geen koop- of verkoopadvies.

## Stand van zaken

| Fase | Stand |
|---|---|
| 1. Basis | Klaar, maar nog niet live op Netlify: daar is jouw account voor nodig |
| 2. Kern | Watchlist, commandobalk en sneltoetsen klaar. Koersen en grafiek wachten op de databron |
| 3. Nieuws en bedrijf | Nog niet begonnen |
| 4. Markt | Nog niet begonnen |
| 5. Diepgang | Rekenregels voor VWAP, volumeprofiel en soorten insidertransacties klaar en getest. Geen scherm en geen data |
| 6. Persoonlijk | Notities, synchronisatie en het invoeren van transacties en alerts klaar. Actuele waarde en het afgaan van alerts wachten op koersen |
| 7. Wereldbol en afwerking | Bol met beurzen en dag en nacht klaar, telefoonontwerp en icoon klaar. Nieuws op de bol ontbreekt |
| 8. Eindcontrole | Nog niet begonnen |

Een scherm zonder aangesloten bron zegt dat ook. Er staan nergens verzonnen koersen of berichten.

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
3. Vul bij **Base directory** `orbit` in. De rest staat al in `netlify.toml`.
4. Ga naar **Project configuration** en dan **Environment variables**. Voeg `ORBIT_PASSWORD_HASH` en
   `ORBIT_SESSION_SECRET` toe, met de waarden uit `npm run wachtwoord`. Vink aan dat ze geheim zijn.
5. Start een nieuwe deploy. Wijzigingen in environment variables werken pas na een nieuwe deploy.

Bijwerken gaat daarna vanzelf bij elke wijziging in de gekozen branch.

**Op je iPhone:** open de site in Safari, tik op Deel en kies **Zet op beginscherm**.

## Beveiliging

- Het wachtwoord staat alleen als scrypt-hash op de server.
- De sessie is een ondertekende cookie (`HttpOnly`, `Secure`, `SameSite=Strict`) van 14 dagen. Een nieuw
  wachtwoord maakt alle oude sessies ongeldig.
- Na 5 mislukte pogingen in een kwartier wordt een adres geblokkeerd. Netlify begrenst ook het aantal per minuut.
- Elke functie behalve inloggen weigert verzoeken zonder sessie. Een test controleert dat voor elk bestand
  in `netlify/functions`, dus ook voor nieuwe.
- De Content Security Policy in `netlify.toml` staat alleen eigen bestanden toe. Nieuwe bronnen komen er één voor één bij.
- Een kopie van je gegevens staat op je apparaat, zodat de app snel start. Uitloggen wist die kopie.

## Synchronisatie

Lijsten, transacties, alerts, notities en indeling staan in Netlify Blobs. Wijzig je op twee apparaten
verschillende dingen, dan blijven beide wijzigingen bewaard. Wijzig je op beide hetzelfde onderdeel, dan wint
het apparaat dat als laatste opslaat.

## Bekende beperkingen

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
