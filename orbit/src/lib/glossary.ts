import type { Screen, Tab } from "./commands";

/** What every figure in ORBIT means, how it is made, and where it is. */
export type Term = { name: string; text: string; formula?: string; source: string; at: { tab: Tab } | { screen: Screen } };
export type TermGroup = { title: string; terms: Term[] };

const FIN = "Finnhub"; const SEC = "SEC EDGAR"; const ALP = "Alpaca"; const FRED = "FRED";
export const GLOSSARY: readonly TermGroup[] = [
  { title: "Koers en handel", terms: [
    { name: "Vorig slot", text: "De laatste officiële koers van de vorige beursdag. De verandering van vandaag is hiermee vergeleken.", source: FIN, at: { tab: "overzicht" } },
    { name: "LIVE, VERTRAAGD, SLOTKOERS", text: "Hoe vers een koers is. Live komt binnen zodra er gehandeld wordt. Slotkoers betekent dat de beurs dicht is.", source: FIN, at: { screen: "terminal" } },
    { name: "VWAP", text: "De gemiddelde prijs van alle handel vandaag, waarbij grote transacties zwaarder tellen. Grote partijen meten hieraan of ze goedkoop of duur kochten.", formula: "som van (prijs × aantal) ÷ totaal aantal", source: ALP, at: { tab: "live" } },
    { name: "Volume", text: "Hoeveel aandelen er van eigenaar wisselden.", source: ALP, at: { tab: "live" } },
    { name: "Volume per prijs", text: "Bij welke prijs het meest is gehandeld. Rond zo'n prijs stopt een beweging vaker, omdat veel mensen daar kochten of verkochten.", source: ALP, at: { tab: "live" } },
    { name: "Blok", text: "Eén heel grote transactie: minstens 10.000 aandelen of $ 200.000. Vaak een fonds of bank.", source: ALP, at: { tab: "live" } },
    { name: "Buiten de beurs", text: "Handel in een dark pool of rechtstreeks bij een handelshuis. Die staat pas na afloop in de cijfers.", source: "Alpaca, gemeld aan FINRA", at: { tab: "live" } },
    { name: "Bèta", text: "Hoe hard een aandeel meebeweegt met de markt. Bij 1,5 beweegt het gemiddeld anderhalf keer zo hard.", source: FIN, at: { tab: "overzicht" } },
    { name: "RSI", text: "Meet of een koers snel is gestegen of gedaald, van 0 tot 100. Boven 70 heet vaak te hard gestegen, onder 30 te hard gedaald.", formula: "100 − 100 ÷ (1 + gemiddelde stijging ÷ gemiddelde daling), 14 perioden", source: "Berekend uit de grafiek", at: { screen: "grafieken" } },
    { name: "Koersgat", text: "De koers opent duidelijk hoger of lager dan het vorige slot, zonder handel ertussen.", source: ALP, at: { screen: "radar" } },
  ] },
  { title: "Waardering", terms: [
    { name: "Beurswaarde", text: "Wat alle aandelen samen kosten.", formula: "koers × aantal aandelen", source: FIN, at: { tab: "overzicht" } },
    { name: "Koers/winst (P/E)", text: "Hoeveel jaar winst je betaalt voor één aandeel. Hoog betekent dat beleggers veel groei verwachten, of dat het duur is.", formula: "koers ÷ winst per aandeel", source: FIN, at: { tab: "overzicht" } },
    { name: "Koers/omzet", text: "Handig bij bedrijven die nog geen winst maken.", formula: "beurswaarde ÷ omzet", source: FIN, at: { tab: "overzicht" } },
    { name: "Koers/boekwaarde", text: "De prijs tegenover wat er op papier overblijft als alle schulden zijn betaald.", formula: "beurswaarde ÷ eigen vermogen", source: FIN, at: { tab: "overzicht" } },
    { name: "EV/EBITDA", text: "De prijs van het hele bedrijf inclusief schuld, tegenover de winst voor rente, belasting en afschrijving.", formula: "(beurswaarde + schuld − geld) ÷ EBITDA", source: FIN, at: { tab: "overzicht" } },
    { name: "Koers/vrije kasstroom", text: "De prijs tegenover het geld dat na investeringen echt overblijft.", formula: "beurswaarde ÷ vrije kasstroom", source: FIN, at: { tab: "overzicht" } },
  ] },
  { title: "Bedrijfscijfers", terms: [
    { name: "Omzet", text: "Alles wat het bedrijf verkocht.", source: SEC, at: { tab: "cijfers" } },
    { name: "Brutomarge", text: "Wat er van elke dollar omzet overblijft na de kosten van het product zelf.", formula: "brutowinst ÷ omzet", source: SEC, at: { tab: "cijfers" } },
    { name: "Operationele marge", text: "Wat er overblijft na alle gewone kosten, voor rente en belasting.", formula: "operationeel resultaat ÷ omzet", source: SEC, at: { tab: "cijfers" } },
    { name: "Winst per aandeel (EPS)", text: "De nettowinst verdeeld over alle aandelen, ook die nog uit opties kunnen komen.", formula: "nettowinst ÷ verwaterd aantal aandelen", source: SEC, at: { tab: "cijfers" } },
    { name: "Vrije kasstroom", text: "Het geld dat echt binnenkomt en overblijft na investeringen.", formula: "operationele kasstroom − investeringen", source: SEC, at: { tab: "cijfers" } },
    { name: "Rendement op eigen vermogen (ROE)", text: "Hoeveel winst het bedrijf maakt met het geld van de aandeelhouders.", formula: "nettowinst ÷ eigen vermogen", source: FIN, at: { tab: "overzicht" } },
    { name: "Current ratio", text: "Of het bedrijf zijn rekeningen van het komende jaar kan betalen. Boven 1 is genoeg.", formula: "vlottende bezittingen ÷ kortlopende schulden", source: FIN, at: { tab: "overzicht" } },
    { name: "Rentedekking", text: "Hoe vaak het bedrijf zijn rente kan betalen uit de winst. Onder 2 is krap.", formula: "operationeel resultaat ÷ rente", source: SEC, at: { tab: "schuld" } },
    { name: "Kredietopslag", text: "Wat een bedrijf boven op de rente van de overheid betaalt om te lenen. Loopt dit op, dan worden beleggers banger.", source: `${FRED} (ICE BofA)`, at: { tab: "schuld" } },
  ] },
  { title: "Grote partijen", terms: [
    { name: "13F", text: "Het verplichte kwartaalrapport waarin fondsen boven $ 100 miljoen melden welke Amerikaanse aandelen ze hebben. Het komt tot 45 dagen later, en shortposities staan er niet in.", source: SEC, at: { screen: "fondsen" } },
    { name: "Weging", text: "Welk deel van alles wat een fonds meldt in één aandeel zit.", formula: "waarde van de positie ÷ totaal", source: SEC, at: { screen: "fondsen" } },
    { name: "Insider", text: "Een bestuurder, commissaris of grote eigenaar. Die moet eigen aan- en verkopen binnen twee werkdagen melden.", source: "SEC, Form 4", at: { tab: "insiders" } },
    { name: "13D en 13G", text: "Meldingen van wie meer dan 5% van een bedrijf heeft. Met 13D wil de eigenaar invloed, met 13G niet.", source: SEC, at: { tab: "insiders" } },
    { name: "Shortpositie", text: "Aandelen die geleend en verkocht zijn, in de hoop ze later goedkoper terug te kopen.", source: "FINRA", at: { tab: "short" } },
    { name: "Dagen om te dekken", text: "Hoeveel dagen handel het kost als alle shorters tegelijk terugkopen. Hoog kan een snelle stijging geven.", formula: "shortpositie ÷ gemiddeld dagvolume", source: "FINRA", at: { tab: "short" } },
    { name: "Niet op tijd geleverd", text: "Aandelen die verkocht zijn maar niet op tijd bij de koper kwamen. Veel ervan kan op schaarste wijzen.", source: "SEC, fails-to-deliver", at: { tab: "short" } },
    { name: "Posities in futures (COT)", text: "Wekelijks overzicht van wie er op een stijging of daling van de S&P 500 staat.", source: "CFTC", at: { screen: "radar" } },
  ] },
  { title: "Opties en onrust", terms: [
    { name: "Verwachte beweging", text: "Hoeveel een aandeel volgens de optieprijzen kan stijgen of dalen tot een datum. In ongeveer twee van de drie gevallen blijft het daarbinnen.", formula: "volatiliteit × wortel van (dagen ÷ 365)", source: ALP, at: { tab: "opties" } },
    { name: "Impliciete volatiliteit (IV)", text: "Hoe onrustig de optiemarkt het komende jaar verwacht, in procenten.", source: ALP, at: { tab: "opties" } },
    { name: "Skew", text: "Of bescherming tegen een daling duurder is dan gokken op een stijging. Positief betekent angst.", formula: "IV van een put − IV van een call, even ver weg", source: ALP, at: { tab: "opties" } },
    { name: "VIX", text: "De verwachte onrust van de S&P 500 voor de komende maand. Rond 15 is rustig, boven 30 is paniek.", source: `${FRED} (Cboe)`, at: { screen: "macro" } },
    { name: "Termijncurve van de VIX", text: "Onrust voor één maand tegenover drie maanden. Is de korte hoger, dan is er nu paniek.", source: `${FRED} (Cboe)`, at: { screen: "macro" } },
  ] },
  { title: "Economie en rente", terms: [
    { name: "Rentecurve", text: "De rente van de Amerikaanse overheid voor elke looptijd. Is lang lenen goedkoper dan kort, dan heet de curve omgekeerd. Dat ging vaak vooraf aan een recessie.", source: "US Treasury", at: { screen: "macro" } },
    { name: "Rendement tot einde looptijd", text: "Wat een obligatie per jaar oplevert als je hem houdt tot hij wordt terugbetaald.", formula: "de rente waarbij alle betalingen samen de koers van nu waard zijn", source: "Berekend door ORBIT", at: { screen: "macro" } },
    { name: "Duration", text: "Hoeveel procent een obligatie daalt als de rente één procentpunt stijgt.", source: "Berekend door ORBIT", at: { screen: "macro" } },
    { name: "Geld in het systeem", text: "Ruwe maat voor hoeveel geld er rondgaat bij banken en beleggers.", formula: "balans van de Fed − kas van de overheid − nachtelijk geparkeerd geld", source: FRED, at: { screen: "radar" } },
    { name: "Handelstekort", text: "Een land koopt meer in het buitenland dan het daar verkoopt.", formula: "invoer − uitvoer", source: `${FRED} (Census Bureau)`, at: { screen: "macro" } },
    { name: "Contango en backwardation", text: "Contango: olie of gas is later duurder dan nu, dus een fonds verliest bij elke verlenging. Backwardation is het omgekeerde en wijst vaak op schaarste nu.", source: ALP, at: { screen: "macro" } },
    { name: "Marktbreedte", text: "Hoeveel aandelen stijgen en dalen. Stijgt de index terwijl de meeste aandelen dalen, dan dragen enkele grote namen de markt.", source: ALP, at: { screen: "radar" } },
    { name: "Sectorrotatie", text: "Welke sectoren het beter of slechter doen dan de hele markt.", formula: "rendement van de sector − rendement van SPY", source: ALP, at: { screen: "radar" } },
  ] },
  { title: "Buiten de beurs", terms: [
  ] },
  { title: "Quant", terms: [
    { name: "Sharpe-ratio", text: "Hoeveel een aandeel opbracht voor elke eenheid onrust. Boven 1 is goed, onder 0 bracht spaargeld meer op.", formula: "(rendement − veilige rente) ÷ onrust, per jaar", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "Sortino-ratio", text: "Zoals de Sharpe-ratio, maar alleen de onrust naar beneden telt.", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "Grootste daling (drawdown)", text: "Het diepste verlies van een top naar het laagste punt erna.", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "VaR 95%", text: "Value at Risk: het dagverlies dat op één van de twintig dagen werd overschreden.", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "Mogelijke koersen", text: "Een berekening met duizenden willekeurige paden uit echte dagen (Monte Carlo). Laat zien hoe ver de koers kan komen, niet welke kant hij op gaat.", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "Backtest", text: "Een regel uitproberen op oude koersen. Een mooi resultaat kan toeval zijn, vooral als je veel regels probeert.", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "Momentum", text: "De verandering over een jaar, zonder de laatste maand.", formula: "koers een maand geleden ÷ koers een jaar geleden − 1", source: "Berekend door ORBIT", at: { screen: "quant" } },
    { name: "Paren", text: "Twee aandelen die meestal samen bewegen. De afstand laat zien hoe ver ze nu uit elkaar liggen.", formula: "(verhouding − gemiddelde van 60 dagen) ÷ standaardafwijking", source: "Berekend door ORBIT", at: { screen: "quant" } },
  ] },
  { title: "Gebeurtenissen", terms: [
    { name: "Relatief volume", text: "Hoeveel er vandaag wordt verhandeld tegenover een normale dag op hetzelfde moment. Bij 3× is er drie keer zoveel handel, vaak door nieuws.", formula: "volume tot nu ÷ (gemiddelde van 20 dagen × deel van de dag)", source: ALP, at: { screen: "kansen" } },
    { name: "Sterke beweging", text: "Hoe vaak een aandeel het afgelopen jaar binnen vijf beursdagen minstens 10% steeg of daalde. Het zegt niet welke kant het nu op gaat.", source: ALP, at: { screen: "kansen" } },
    { name: "Ruimte bij een overname", text: "Het verschil tussen het bod en de koers. Hoe groter, hoe minder zeker beleggers zijn dat de overname doorgaat, of hoe langer het nog duurt.", formula: "bod ÷ koers − 1", source: SEC, at: { screen: "overnames" } },
    { name: "8-K", text: "De melding die een bedrijf binnen vier werkdagen moet doen bij belangrijk nieuws, zoals cijfers of een nieuwe topman.", source: SEC, at: { tab: "waarom" } },
    { name: "10-K", text: "Het jaarverslag dat elk Amerikaans beursbedrijf bij de SEC inlevert.", source: SEC, at: { tab: "jaarverslag" } },
    { name: "Winstverrassing", text: "Hoeveel de echte winst per aandeel afweek van wat analisten verwachtten.", formula: "(echt − verwacht) ÷ verwacht", source: FIN, at: { tab: "analisten" } },
  ] },
];

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export function findTerms(question: string): TermGroup[] {
  const words = plain(question).split(/\s+/).filter(Boolean);
  return GLOSSARY.map((g) => ({ ...g, terms: g.terms.filter((t) => { const all = plain(`${t.name} ${t.text} ${t.formula ?? ""} ${t.source}`); return words.every((w) => all.includes(w)); }) })).filter((g) => g.terms.length > 0);
}
