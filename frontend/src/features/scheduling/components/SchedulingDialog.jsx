import { useEffect, useRef } from "react";

export default function SchedulingDialog({ title, busy, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="scheduling-dialog" aria-labelledby="scheduling-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="scheduling-dialog-header"><h2 id="scheduling-dialog-title">{title}</h2><button type="button" className="secondary-action" aria-label="Close scheduling dialog" disabled={busy} onClick={onClose}>Close</button></header>
    {children}
  </dialog>;
}
