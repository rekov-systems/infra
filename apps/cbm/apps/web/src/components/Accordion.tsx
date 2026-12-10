"use client";

import { useId, useState, type ReactNode } from "react";

export function Accordion({
  title,
  badge,
  children,
  defaultOpen = false,
}: {
  title: string;
  badge?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <section className="section">
      <button
        type="button"
        className="accordion-header"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          {title}
          {badge ? <span className="ml-2 text-xs font-normal text-[var(--muted)]">{badge}</span> : null}
        </span>
        <span aria-hidden className="text-[var(--muted)]">
          {open ? "−" : "+"}
        </span>
      </button>
      {open ? (
        <div id={panelId} className="section-body">
          {children}
        </div>
      ) : null}
    </section>
  );
}
