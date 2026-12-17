import { useState } from 'react';
import { useApp, type Settings } from '../store/AppContext';
import { TopBar, Toggle } from '../components/ui';
import { LANGS, LANG_META } from '../translations';
import { sfx } from '../lib/sound';

const VERSION = '1.0.0';

export function SettingsPage() {
  const { t, settings, updateSettings, lang, confirm, clearHistory, toast, online, home } = useApp();
  const [info, setInfo] = useState<'about' | 'privacy' | null>(null);

  const Row = ({ k, title, desc }: { k: 'sound' | 'animations' | 'confetti' | 'haptics'; title: string; desc: string }) => (
    <div className="setting-row">
      <div>
        <div className="setting-title">{title}</div>
        <div className="setting-desc">{desc}</div>
      </div>
      <Toggle
        checked={settings[k]}
        label={title}
        onChange={(v) => {
          updateSettings({ [k]: v } as Partial<Settings>);
          if (k === 'sound' && v) setTimeout(() => sfx.select(), 0);
        }}
      />
    </div>
  );

  return (
    <div className="page page-settings">
      <TopBar title={t('settings.title')} />

      <section className="card">
        <h3 className="card-title">🌐 {t('settings.language')}</h3>
        <div className="segmented">
          {LANGS.map((l) => (
            <button key={l} className={l === lang ? 'active' : ''} onClick={() => { sfx.click(); updateSettings({ language: l }); }}>
              {LANG_META[l].flag} {LANG_META[l].label}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <Row k="sound" title={`🔊 ${t('settings.sound')}`} desc={t('settings.soundDesc')} />
        <Row k="animations" title={`✨ ${t('settings.animations')}`} desc={t('settings.animationsDesc')} />
      </section>

      <section className="card">
        <h3 className="card-title">🎆 {t('settings.effects')}</h3>
        <Row k="confetti" title={t('settings.confetti')} desc={t('settings.confettiDesc')} />
        <Row k="haptics" title={t('settings.haptics')} desc={t('settings.hapticsDesc')} />
        <div className="setting-row column">
          <div className="setting-title">{t('settings.spinSpeed')}</div>
          <div className="segmented">
            {(['fast', 'normal', 'slow'] as const).map((s) => (
              <button key={s} className={settings.spinSpeed === s ? 'active' : ''} disabled={!settings.animations} onClick={() => { sfx.click(); updateSettings({ spinSpeed: s }); }}>
                {t(`settings.speed.${s}`)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">🗂 {t('settings.data')}</h3>
        <p className="muted small">{online.synced ? `☁️ ${t('settings.synced')}` : `📱 ${t('settings.local')}`}</p>
        <button
          className="btn btn-danger-ghost btn-block"
          onClick={async () => {
            const ok = await confirm({ title: t('settings.clearTitle'), text: t('settings.clearText'), confirmLabel: t('common.delete'), danger: true });
            if (ok) {
              await clearHistory();
              toast(t('settings.cleared'), 'success');
            }
          }}
        >
          🗑 {t('settings.clearHistory')}
        </button>
      </section>

      <section className="card">
        <button className="link-row" onClick={() => setInfo(info === 'about' ? null : 'about')}>
          ℹ️ {t('settings.about')} <span>{info === 'about' ? '−' : '+'}</span>
        </button>
        {info === 'about' && (
          <div className="info-text">
            <p>{t('settings.aboutText')}</p>
            <p className="muted small">Spin Bot · @{online.botUsername} · {t('settings.version', { v: VERSION })}</p>
          </div>
        )}
        <button className="link-row" onClick={() => setInfo(info === 'privacy' ? null : 'privacy')}>
          🔒 {t('settings.privacy')} <span>{info === 'privacy' ? '−' : '+'}</span>
        </button>
        {info === 'privacy' && (
          <div className="info-text">
            <p>{t('settings.privacyText')}</p>
          </div>
        )}
      </section>

      <button className="btn btn-ghost btn-block" onClick={home}>
        🏠 {t('common.menu')}
      </button>
    </div>
  );
}
