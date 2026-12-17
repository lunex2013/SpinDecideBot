import { useApp } from '../store/AppContext';
import { LangSwitch, Logo } from '../components/ui';
import { GAME_LIST } from '../games/registry';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';

export function HomePage() {
  const { t, navigate, online, stats } = useApp();
  const go = (r: Parameters<typeof navigate>[0]) => {
    sfx.unlock();
    sfx.click();
    haptics.impact('light');
    navigate(r);
  };
  return (
    <div className="page page-home">
      <header className="home-top">
        <Logo />
        <LangSwitch compact />
      </header>

      <section className="home-hero">
        <h1 className="gradient-text">{t('home.welcome')}</h1>
        <p className="muted">{t('home.subtitle')}</p>
      </section>

      <section className="game-cards">
        {GAME_LIST.map((g, i) => (
          <article key={g.id} className={`game-card accent-${g.accent}`} style={{ animationDelay: `${i * 80}ms` }}>
            <div className="game-card-bg" aria-hidden />
            <div className="game-card-icon" aria-hidden>
              {g.icon}
            </div>
            <div className="game-card-body">
              <h2>{t(g.titleKey)}</h2>
              <p>{t(g.descKey)}</p>
              <div className="game-card-foot">
                <span className="chip chip-dim">👥 {t('home.players')}</span>
                <button className="btn btn-primary" onClick={() => go({ name: 'game', game: g.id })}>
                  ▶ {t('home.play')}
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      {online.auth && online.multiplayer && (
        <button className="btn btn-ghost btn-block online-join" onClick={() => go({ name: 'room' })}>
          🌐 {t('home.online')}
        </button>
      )}

      <nav className="home-menu">
        <button className="menu-tile" onClick={() => go({ name: 'help' })}>
          <span className="tile-icon">❓</span>
          {t('home.help')}
        </button>
        <button className="menu-tile" onClick={() => go({ name: 'settings' })}>
          <span className="tile-icon">⚙️</span>
          {t('home.settings')}
        </button>
        <button className="menu-tile" onClick={() => go({ name: 'history' })}>
          <span className="tile-icon">📊</span>
          {t('home.history')}
          {stats.games > 0 && <span className="tile-badge">{stats.games}</span>}
        </button>
        <button className="menu-tile" onClick={() => go({ name: 'prompts' })}>
          <span className="tile-icon">✍️</span>
          {t('home.prompts')}
        </button>
      </nav>
    </div>
  );
}
