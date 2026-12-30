import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { HELP, SCREEN_WORDS, parseCommand } from "../lib/commands";
import { useUser } from "../state/user";
import { useView } from "../state/view";
import { execute } from "./actions";

type Suggestion = { value: string; label: string };
const HISTORY_KEY = "historie";

function useSuggestions(input: string): Suggestion[] {
  const lists = useUser((s) => s.data.watchlists);
  const history = useUser((s) => s.data.layout[HISTORY_KEY]) as string[] | undefined;
  return useMemo(() => {
    const text = input.trimStart().toUpperCase();
    const past = (Array.isArray(history) ? history : []).map((value) => ({ value, label: "Eerder gebruikt" }));
    if (!text) return past.slice(0, 7);
    const [symbol, rest] = text.split(/\s+(.*)/s);
    const known = [...new Set(Object.values(lists).flatMap((l) => l.symbols))];
    const all: Suggestion[] = [
      ...past,
      ...known.map((value) => ({ value, label: "In je lijsten" })),
      ...Object.keys(SCREEN_WORDS).map((value) => ({ value, label: "Scherm" })),
      { value: "HELP", label: "Alle commando's" },
    ];
    if (rest !== undefined && known.includes(symbol!))
      for (const { input: example, result } of HELP)
        if (example.startsWith("NVDA ")) all.push({ value: example.replace("NVDA", symbol!), label: result });
    const seen = new Set<string>();
    return all
      .filter(({ value }) => value.toUpperCase().startsWith(text) && !seen.has(value) && seen.add(value))
      .slice(0, 7);
  }, [input, lists, history]);
}

export function CommandBar() {
  const [input, setInput] = useState("");
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const open = useView((s) => s.commandOpen);
  const ref = useRef<HTMLInputElement>(null);
  const suggestions = useSuggestions(input);

  useEffect(() => {
    if (open) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [open]);

  const close = () => {
    useView.setState({ commandOpen: false });
    setActive(-1);
    ref.current?.blur();
  };
  const run = (text: string) => {
    const problem = execute(parseCommand(text));
    setError(problem);
    if (problem) return;
    const clean = text.trim().replace(/\s+/g, " ");
    useUser.getState().update("layout", (layout) => {
      const old = Array.isArray(layout[HISTORY_KEY]) ? (layout[HISTORY_KEY] as string[]) : [];
      return { ...layout, [HISTORY_KEY]: [clean, ...old.filter((h) => h !== clean)].slice(0, 30) };
    });
    setInput("");
    close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const count = suggestions.length + 1;
      setActive((a) => ((a + 1 + (e.key === "ArrowDown" ? 1 : -1) + count) % count) - 1);
    } else if (e.key === "Tab" && !e.shiftKey && suggestions.length > 0 && input) {
      e.preventDefault();
      setInput(suggestions[Math.max(active, 0)]!.value);
      setActive(-1);
    } else if (e.key === "Escape") {
      setInput("");
      setError(null);
      close();
    }
  };

  return (
    <form
      className="command"
      role="search"
      data-open={open || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        run(suggestions[active]?.value ?? input);
      }}
    >
      <span className="command-prompt" aria-hidden="true">›</span>
      <input
        ref={ref}
        role="combobox"
        aria-label="Commando of symbool"
        aria-expanded={open && suggestions.length > 0}
        aria-controls="command-list"
        aria-activedescendant={active >= 0 ? `command-${active}` : undefined}
        aria-autocomplete="list"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        placeholder="Symbool of commando, zoals NVDA 1D"
        value={input}
        onFocus={() => useView.setState({ commandOpen: true })}
        onBlur={() => useView.setState({ commandOpen: false })}
        onChange={(e) => {
          setInput(e.target.value);
          setActive(-1);
          setError(null);
        }}
        onKeyDown={onKey}
      />
      <kbd>/</kbd>
      <button className="command-go" type="submit" onMouseDown={(e) => e.preventDefault()}>Ga</button>
      {error && <p className="command-error" role="alert">{error}</p>}
      {open && !error && suggestions.length > 0 && (
        <ul id="command-list" className="command-list" role="listbox" aria-label="Suggesties">
          {suggestions.map((s, i) => (
            <li
              key={s.value}
              id={`command-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                run(s.value);
              }}
            >
              <b>{s.value}</b>
              <span>{s.label}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
