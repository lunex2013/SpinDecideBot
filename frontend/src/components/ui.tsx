import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../store/AppContext';
import { LANGS, LANG_META, type Lang } from '../translations';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div className={`logo logo-${size}`}>
      <svg className="logo-mark" viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <linearGradient id="lg1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6efdc" />
            <stop offset="0.5" stopColor="#d4b97f" />
            <stop offset="1" stopColor="#efe5cc" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="18" fill="none" stroke="url(#lg1)" strokeWidth="3" />
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            d="M20 20 L20 5 A15 15 0 0 1 30.6 9.4 Z"
            fill={i % 2 ? '#d4b97f' : '#9aa58a'}
            opacity={i % 2 ? 0.85 : 0.7}
            transform={`rotate(${i * 45} 20 20)`}
          />
        ))}
        <circle cx="20" cy="20" r="5" fill="#2a2c25" stroke="#f4eedf" strokeWidth="1.5" />
      </svg>
      <span className="logo-text">
        Spin <b>Bot</b>
      </span>
    </div>
  );
}

export function TopBar({ title, right, onBack }: { title?: ReactNode; right?: ReactNode; onBack?: () => void }) {
  const { back, t } = useApp();
  return (
    <header className="topbar">
      <button className="icon-btn" onClick={() => { sfx.click(); (onBack ?? back)(); }} aria-label={t('common.back')}>
        <svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div className="topbar-title">{title}</div>
      <div className="topbar-right">{right}</div>
    </header>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => {
        haptics.select();
        onChange(!checked);
      }}
    >
      <span className="knob" />
    </button>
  );
}

export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const { lang, updateSettings, t } = useApp();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const pick = (l: Lang) => {
    sfx.click();
    haptics.select();
    updateSettings({ language: l });
    setOpen(false);
  };
  return (
    <div className="lang-switch" onPointerDown={(e) => e.stopPropagation()}>
      <button className="pill" onClick={() => setOpen((o) => !o)} aria-label={t('lang.label')} aria-expanded={open}>
        <span aria-hidden>🌐</span> {compact ? LANG_META[lang].short : `${LANG_META[lang].flag} ${LANG_META[lang].label}`}
      </button>
      {open && (
        <div className="lang-menu" role="menu">
          {LANGS.map((l) => (
            <button key={l} role="menuitem" className={l === lang ? 'active' : ''} onClick={() => pick(l)}>
              <span>{LANG_META[l].flag}</span> {LANG_META[l].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className={`toast toast-${x.kind}`}>
          {x.text}
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const { confirmReq, closeConfirm, t } = useApp();
  if (!confirmReq) return null;
  return (
    <div className="modal-backdrop" onClick={() => closeConfirm(false)}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>{confirmReq.title}</h3>
        {confirmReq.text && <p>{confirmReq.text}</p>}
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={() => closeConfirm(false)}>
            {t('common.cancel')}
          </button>
          <button
            className={`btn ${confirmReq.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              sfx.click();
              closeConfirm(true);
            }}
          >
            {confirmReq.confirmLabel ?? t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Modal({ children, onClose, className = '' }: { children: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
