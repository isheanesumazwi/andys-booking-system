import { useEffect, useRef } from 'react';
import { LoaderCircle, X } from 'lucide-react';

export function Notice({ children, success = false }) {
  return children ? <div className={`notice ${success ? 'notice-success' : ''}`} role={success ? 'status' : 'alert'}>{children}</div> : null;
}

export function Spinner() { return <LoaderCircle className="spin" size={18} aria-hidden="true" />; }

// A modal dialog that returns focus to where it was opened from.
export function Dialog({ title, onClose, className = '', children }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className={`modal ${className}`} aria-labelledby="dialog-title" onCancel={(e) => { e.preventDefault(); close.current(); }}>
    <header className="modal-header"><h2 id="dialog-title">{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={21} /></button></header>
    <div className="modal-body">{children}</div>
  </dialog>;
}
