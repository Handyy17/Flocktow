"use client";

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "./icon";

const focusable = "button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], summary";

export function Dialog({ title, children, close, drawer = false, wide = false, footer }: {
  title: string; children: ReactNode; close: () => void; drawer?: boolean; wide?: boolean; footer?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const previous = document.activeElement;
    root.current?.querySelector<HTMLElement>(focusable)?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [title]);

  function handleKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      return close();
    }
    if (e.key !== "Tab") return;
    const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(focusable)).filter(el => el.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }

  return (
    <div className={drawer ? "drawer-overlay" : "overlay"} ref={root}
      onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={handleKey}>
      <section className={drawer ? "drawer" : wide ? "modal wide" : "modal"} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="iconbtn" aria-label={drawer ? "Tutup detail" : "Tutup dialog"} onClick={close}>
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className={drawer ? "drawer-body" : "modal-body"}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </section>
    </div>
  );
}

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <div className="detail-row"><span>{label}</span><b>{children}</b></div>;
}

export function DetailActions({ edit, close }: { edit: () => void; close: () => void }) {
  return (
    <div style={{ margin: "23px 0" }}>
      <button className="btn primary" onClick={edit}><Icon name="edit" size={15} /> Edit</button>{" "}
      <button className="btn" onClick={close}>Tutup</button>
    </div>
  );
}
