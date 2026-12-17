import { useState } from 'react';
import { MAX_CUSTOM_PROMPT_LENGTH } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { TopBar } from '../components/ui';
import { BUILTIN_COUNT } from '../translations';

export function PromptsPage() {
  const { t, customPrompts, addPrompt, deletePrompt } = useApp();
  const [kind, setKind] = useState<'truth' | 'dare'>('truth');
  const [text, setText] = useState('');
  const list = customPrompts.filter((p) => p.kind === kind);

  return (
    <div className="page page-prompts">
      <TopBar title={t('prompts.title')} />
      <p className="muted">{t('prompts.hint')}</p>
      <div className="segmented">
        <button className={kind === 'truth' ? 'active' : ''} onClick={() => setKind('truth')}>
          💬 {t('prompts.truths')} ({customPrompts.filter((p) => p.kind === 'truth').length})
        </button>
        <button className={kind === 'dare' ? 'active' : ''} onClick={() => setKind('dare')}>
          🔥 {t('prompts.dares')} ({customPrompts.filter((p) => p.kind === 'dare').length})
        </button>
      </div>
      <form
        className="prompt-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await addPrompt(kind, text)) setText('');
        }}
      >
        <textarea
          className="input"
          rows={3}
          value={text}
          maxLength={MAX_CUSTOM_PROMPT_LENGTH}
          placeholder={kind === 'truth' ? t('prompts.placeholderTruth') : t('prompts.placeholderDare')}
          aria-label={kind === 'truth' ? t('prompts.placeholderTruth') : t('prompts.placeholderDare')}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="prompt-form-foot">
          <span className="muted small">
            {text.length}/{MAX_CUSTOM_PROMPT_LENGTH} · {t('prompts.builtin', { n: BUILTIN_COUNT[kind] })}
          </span>
          <button className="btn btn-primary" type="submit">
            ＋ {t('prompts.add')}
          </button>
        </div>
      </form>
      {list.length === 0 ? (
        <div className="empty-state">{t('prompts.empty')}</div>
      ) : (
        <ul className="prompt-list">
          {list.map((p) => (
            <li key={p.id}>
              <span>{p.text}</span>
              <button className="icon-btn danger" aria-label={t('common.delete')} onClick={() => deletePrompt(p.id)}>
                🗑
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
