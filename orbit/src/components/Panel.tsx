import { Component, type ReactNode, useEffect, useRef, useState } from "react";

type Props = {
  title: ReactNode;
  id: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Shown at the right of the title: source and time of the data. */
  meta?: ReactNode;
  onSwap?: (from: string, to: string) => void;
};

export function Panel({ title, id, actions, children, className = "", meta, onSwap }: Props) {
  const [full, setFull] = useState(false);
  const [target, setTarget] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const toggle = (event: Event) => {
      const wanted = (event as CustomEvent<string>).detail;
      if (wanted === "escape") setFull(false);
      else if (ref.current?.contains(document.activeElement) || (wanted === "main" && ref.current?.dataset.main))
        setFull((f) => !f);
    };
    window.addEventListener("orbit:fullscreen", toggle);
    return () => window.removeEventListener("orbit:fullscreen", toggle);
  }, []);

  return (
    <section
      ref={ref}
      className={`panel ${className}`}
      data-panel={id}
      data-main={id === "chart" || undefined}
      data-full={full || undefined}
      data-target={target || undefined}
      tabIndex={-1}
      aria-label={typeof title === "string" ? title : id}
      onDragOver={(e) => {
        if (!onSwap || !e.dataTransfer.types.includes("orbit/panel")) return;
        e.preventDefault();
        setTarget(true);
      }}
      onDragLeave={() => setTarget(false)}
      onDrop={(e) => {
        const from = e.dataTransfer.getData("orbit/panel");
        setTarget(false);
        if (from && from !== id) onSwap?.(from, id);
      }}
    >
      <header
        className="panel-head"
        draggable={onSwap ? true : undefined}
        onDragStart={(e) => {
          e.dataTransfer.setData("orbit/panel", id);
          e.dataTransfer.effectAllowed = "move";
        }}
      >
        <h2>{title}</h2>
        {meta && <span className="panel-meta">{meta}</span>}
        <span className="panel-actions">
          {actions}
          <button
            className="icon-btn"
            type="button"
            onClick={() => setFull(!full)}
            aria-pressed={full}
            aria-label={full ? "Paneel verkleinen" : "Paneel schermvullend"}
            title={full ? "Verkleinen (Esc)" : "Schermvullend (F)"}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={full ? "M6 2v4H2M10 14v-4h4" : "M9.5 2.5h4v4M6.5 13.5h-4v-4"} />
            </svg>
          </button>
        </span>
      </header>
      <div className="panel-body" tabIndex={0}>
        <Guard>{children}</Guard>
      </div>
    </section>
  );
}

/** One broken panel must never take the others down. */
export class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Message
        title="Dit onderdeel is gestopt"
        action={<button className="btn" onClick={() => this.setState({ failed: false })}>Opnieuw proberen</button>}
      >
        De rest van het scherm werkt gewoon door.
      </Message>
    );
  }
}

export function Message({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="message">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export const Loading = ({ label = "Laden" }: { label?: string }) => (
  <div className="loading" role="status">
    <span aria-hidden="true" />
    {label}…
  </div>
);
