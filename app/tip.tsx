"use client";
import { useId, useState } from "react";

/** A "?" that explains a term on hover, keyboard focus or tap. Fixed position, so scrolling tables cannot cut it off. */
export function Tip({ about, children }: { about: string; children: string }) {
  const id = useId();
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 24);
    setAt({ left: Math.max(12, Math.min(r.left - 20, window.innerWidth - width - 12)), top: r.bottom + 8 });
  };
  return (
    <span className="tip">
      <button type="button" aria-label={`What does "${about}" mean?`} aria-describedby={at ? id : undefined}
        onMouseEnter={(e) => show(e.currentTarget)} onMouseLeave={() => setAt(null)}
        onFocus={(e) => show(e.currentTarget)} onBlur={() => setAt(null)}
        onClick={(e) => show(e.currentTarget)} onKeyDown={(e) => e.key === "Escape" && setAt(null)}>?</button>
      {at && <span role="tooltip" id={id} style={at}>{children}</span>}
    </span>
  );
}
