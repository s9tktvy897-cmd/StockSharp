import { Message, Panel } from "../components/Panel";
import type { Screen } from "../lib/commands";
import { SCREENS } from "../state/view";

const TEXT: Partial<Record<Screen, string>> = {
  grafieken: "Hier komen 1, 2 of 4 grafieken naast elkaar.",
  heatmap: "Hier komt de kaart van de markt, per sector en naar beurswaarde.",
  sectoren: "Hier komt de ranglijst van de 11 Amerikaanse sectoren.",
  nieuws: "Hier komen algemeen nieuws, nieuws per aandeel en nieuws over je watchlist.",
  agenda: "Hier komen economische cijfers en kwartaalcijfers.",
  screener: "Hier komen de filters en de grootste stijgers en dalers.",
  radar: "Hier komt wat er vandaag opvalt in je watchlist en de markt.",
};

export default function Pending({ screen }: { screen: Screen }) {
  return (
    <div className="single">
      <Panel id={screen} title={SCREENS.find((s) => s.id === screen)!.label}>
        <Message title="Databron nog niet aangesloten">{TEXT[screen]} Zonder gecontroleerde bron blijft dit scherm bewust leeg.</Message>
      </Panel>
    </div>
  );
}
