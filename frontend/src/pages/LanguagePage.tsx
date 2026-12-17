import { useState } from 'react';
import { useApp } from '../store/AppContext';
import { Logo } from '../components/ui';
import { LANGS, LANG_META, makeT, type Lang } from '../translations';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';

/** First launch: choose the language. */
export function LanguagePage() {
  const { lang, updateSettings, navigate } = useApp();
  const [choice, setChoice] = useState<Lang>(lang);
  const t = makeT(choice); // preview texts in the language being chosen
  return (
    <div className="page page-lang">
      <div className="lang-hero">
        <Logo size="lg" />
        <h1>{t('lang.title')}</h1>
        <p className="muted">{t('lang.subtitle')}</p>
      </div>
      <div className="lang-options">
        {LANGS.map((l) => (
          <button
            key={l}
            className={`lang-option ${choice === l ? 'selected' : ''}`}
            onClick={() => {
              sfx.unlock();
              sfx.click();
              haptics.select();
              setChoice(l);
            }}
          >
            <span className="flag">{LANG_META[l].flag}</span>
            <span>{LANG_META[l].label}</span>
            <span className="check">{choice === l ? '✓' : ''}</span>
          </button>
        ))}
      </div>
      <button
        className="btn btn-primary btn-lg btn-block"
        onClick={() => {
          updateSettings({ language: choice });
          navigate({ name: 'home' }, { replace: true });
        }}
      >
        {t('lang.continue')} →
      </button>
    </div>
  );
}
