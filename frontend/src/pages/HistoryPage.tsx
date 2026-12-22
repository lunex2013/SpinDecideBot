import { useApp } from '../store/AppContext';
import { TopBar } from '../components/ui';
import { gameMeta } from '../games/registry';

export function HistoryPage() {
  const { t, stats, history, lang } = useApp();
  const fmt = new Intl.DateTimeFormat(lang === 'uz' ? 'uz-Latn' : lang, { dateStyle: 'medium', timeStyle: 'short' });
  const tiles: [string, number, string][] = [
    ['🎮', stats.games, t('history.games')],
    ['🔄', stats.rounds, t('history.rounds')],
    ['💬', stats.truths, t('history.truths')],
    ['🔥', stats.dares, t('history.dares')],
    ['✅', stats.done, t('history.done')],
    ['⏭', stats.skipped, t('history.skipped')],
  ];
  return (
    <div className="page page-history">
      <TopBar title={t('history.title')} />
      <section>
        <div className="section-label">{t('history.stats')}</div>
        <div className="stat-grid">
          {tiles.map(([icon, n, label]) => (
            <div key={label} className="stat-tile">
              <div className="stat-icon">{icon}</div>
              <div className="stat-num">{n}</div>
              <div className="stat-label">{label}</div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <div className="section-label">{t('history.recent')}</div>
        {history.length === 0 ? (
          <div className="empty-state">🎡 {t('history.empty')}</div>
        ) : (
          <ul className="history-list">
            {history.slice(0, 30).map((h) => {
              const meta = gameMeta(h.game);
              return (
                <li key={h.sessionId} className="history-item">
                  <div className="history-icon">{meta.icon}</div>
                  <div className="history-body">
                    <div className="history-top">
                      <b>{t(meta.titleKey)}</b>
                      <span className="muted small">{fmt.format(new Date(h.updatedAt))}</span>
                    </div>
                    {h.winner ? (
                      <div className="history-winner">
                        🏆{' '}
                        {h.game === 'mafia'
                          ? t(h.winner === 'town' ? 'mafia.win.town' : 'mafia.win.mafia')
                          : t('history.winner', { name: h.winner })}
                      </div>
                    ) : (
                      h.game !== 'tod' && <div className="muted small">{t('history.inProgress')}</div>
                    )}
                    <div className="muted small">{t('history.players', { list: h.players.join(', ') })}</div>
                    <div className="muted small">{t('history.roundsN', { n: h.rounds })}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
