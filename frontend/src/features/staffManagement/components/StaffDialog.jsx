import { useEffect, useRef } from "react";

export default function StaffDialog({ title, busy = false, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="staff-dialog" aria-labelledby="staff-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="staff-dialog-header">
      <h2 id="staff-dialog-title">{title}</h2>
      <button type="button" className="secondary-action" onClick={onClose} disabled={busy} aria-label="Close staff dialog">Close</button>
    </header>
    {children}
  </dialog>;
}
