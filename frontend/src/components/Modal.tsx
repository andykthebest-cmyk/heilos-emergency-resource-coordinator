import type { FormEvent, ReactNode } from 'react';
import { X } from 'lucide-react';

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`modal-panel ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <header className="modal-header"><div><p className="eyebrow">WORKSPACE UPDATE</p><h2 id="modal-title">{title}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></header>
      {children}
    </section>
  </div>;
}

export function FormActions({ onCancel, submitLabel = 'Save changes' }: { onCancel: () => void; submitLabel?: string }) {
  return <div className="form-actions"><button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary">{submitLabel}</button></div>;
}

export function onFormSubmit(event: FormEvent<HTMLFormElement>, submit: (data: FormData) => void) {
  event.preventDefault();
  try { submit(new FormData(event.currentTarget)); } catch (error) { window.alert(error instanceof Error ? error.message : 'The form could not be saved.'); }
}
