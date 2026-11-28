import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** Rendered on the body, so it covers every bar whatever the page's stacking. */
export function Overlay({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return createPortal(
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      {children}
    </div>,
    document.body,
  );
}

export function Confirm(props: { title: string; body: ReactNode; confirm: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Overlay onClose={props.onCancel}>
      <div className="modal card" role="dialog" aria-modal="true" aria-label={props.title}>
        <h2>{props.title}</h2>
        <div className="note">{props.body}</div>
        <div className="buttons">
          <button className="btn ghost" onClick={props.onCancel}>Cancel</button>
          <button className={`btn ${props.danger ? "danger" : "primary"}`} onClick={props.onConfirm}>{props.confirm}</button>
        </div>
      </div>
    </Overlay>
  );
}
