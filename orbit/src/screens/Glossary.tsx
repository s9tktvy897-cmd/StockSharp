import { useMemo, useState } from "react";
import { Message, Panel } from "../components/Panel";
import { TABS } from "../components/tabNames";
import { type Term, findTerms } from "../lib/glossary";
import { SCREENS, useView } from "../state/view";

function Open({ at }: { at: Term["at"] }) {
  const { select, go, symbol } = useView();
  const label = "tab" in at ? `${symbol}, ${TABS.find((t) => t.id === at.tab)!.label}` : SCREENS.find((s) => s.id === at.screen)!.label;
  return <button className="link" type="button" onClick={() => ("tab" in at ? select(symbol, { screen: "terminal", tab: at.tab }) : go(at.screen))}>Bekijk bij {label}</button>;
}

export default function Glossary() {
  const [text, setText] = useState("");
  const groups = useMemo(() => findTerms(text), [text]);
  return (
    <div className="single">
      <Panel id="begrippen" title="Begrippen" meta="Wat elk cijfer betekent en waar het vandaan komt">
        <div className="toolbar"><input type="search" className="wide-search" aria-label="Zoek een begrip" placeholder="Zoek een begrip, zoals VWAP of marge" value={text} onChange={(e) => setText(e.target.value)} /></div>
        <div className="glossary">
          {groups.length === 0 && <Message title="Niets gevonden">Probeer een korter woord.</Message>}
          {groups.map((g) => (
            <section key={g.title}>
              <h3 className="list-title">{g.title}</h3>
              <dl>{g.terms.map((t) => (
                <div key={t.name}>
                  <dt>{t.name}</dt>
                  <dd>
                    <p>{t.text}</p>
                    {t.formula && <p className="formula">{t.formula}</p>}
                    <p className="source">Bron: {t.source}. <Open at={t.at} /></p>
                  </dd>
                </div>
              ))}</dl>
            </section>
          ))}
        </div>
      </Panel>
    </div>
  );
}
