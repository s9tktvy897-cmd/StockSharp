import { Message, Panel } from "../components/Panel";
import type { Screen } from "../lib/commands";
import { SCREENS } from "../state/view";

const TEXT: Partial<Record<Screen, string>> = {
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
