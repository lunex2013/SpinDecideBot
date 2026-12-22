import { useState } from 'react';
import { useApp } from '../store/AppContext';
import { TopBar } from '../components/ui';
import type { TKey } from '../translations';
import { openTelegramLink } from '../lib/telegram';

const SECTIONS = [1, 2, 8, 3, 4, 5, 6, 7] as const;
const ICONS = ['🎡', '🔥', '🕵️', '👥', '🌐', '⟳', '💡', '✉️'];

export function HelpPage() {
  const { t, home, online } = useApp();
  const [open, setOpen] = useState<number | null>(1);
  return (
    <div className="page page-help">
      <TopBar title={t('help.title')} />
      <div className="accordion">
        {SECTIONS.map((n, i) => {
          const isOpen = open === n;
          return (
            <section key={n} className={`acc-item ${isOpen ? 'open' : ''}`}>
              <button className="acc-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : n)}>
                <span className="acc-icon">{ICONS[i]}</span>
                <span className="acc-title">
                  {i + 1}. {t(`help.s${n}.title` as TKey)}
                </span>
                <span className="acc-chevron">⌄</span>
              </button>
              {isOpen && (
                <div className="acc-body">
                  {t(`help.s${n}.body` as TKey)
                    .split('\n')
                    .map((line, j) => (line.trim() ? <p key={j}>{line}</p> : <br key={j} />))}
                  {n === 7 && (
                    <button className="btn btn-primary" onClick={() => openTelegramLink(`https://t.me/${online.botUsername}`)}>
                      💬 {t('help.openBot')}
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <button className="btn btn-ghost btn-block" onClick={home}>
        🏠 {t('common.menu')}
      </button>
    </div>
  );
}
