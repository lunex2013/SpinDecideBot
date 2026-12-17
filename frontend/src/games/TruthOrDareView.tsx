import { useEffect, useMemo } from 'react';
import { activePlayers, type PromptKind } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { Wheel } from '../components/Wheel';
import { GameTopBar, RoomBar, useSpinAnimation, useSpinDuration, type GameController } from './GameView';
import { prompts, BUILTIN_COUNT } from '../translations';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';

export function TruthOrDareView({ ctl }: { ctl: GameController }) {
  const { t, lang, toastError, toast, customPrompts } = useApp();
  const { state, dispatch } = ctl;
  const players = useMemo(() => activePlayers(state), [state]);
  const duration = useSpinDuration();
  const { animating, finish } = useSpinAnimation(state);
  const selected = state.players.find((p) => p.id === state.selectedId);
  const showPick = state.phase === 'picked' && !animating && !!selected;
  const showPrompt = state.phase === 'prompt' && !!state.prompt && !!selected;

  useEffect(() => {
    if (showPick) {
      sfx.select();
      haptics.notify('success');
    }
  }, [showPick]);

  const promptText = (() => {
    const p = state.prompt;
    if (!p) return '';
    if (p.text) return p.text;
    return prompts[lang][p.kind][p.index ?? 0] ?? '';
  })();

  const spin = () => {
    const err = dispatch({ type: 'spin' });
    if (err) toastError(err);
  };

  const choose = (kind: PromptKind) => {
    sfx.pop();
    haptics.impact('medium');
    const custom = customPrompts.filter((p) => p.kind === kind).map((p) => p.text);
    const err = dispatch({ type: 'choose', kind, pool: { builtin: BUILTIN_COUNT[kind], custom } });
    if (err) toastError(err);
  };

  const resolve = (result: 'done' | 'skip' | 'next') => {
    sfx.click();
    const err = dispatch({ type: 'resolve', result, spinAgain: result === 'next' });
    if (err) return toastError(err);
    if (result === 'done') {
      haptics.notify('success');
      toast(t('tod.saved'), 'success');
    } else if (result === 'skip') {
      toast(t('tod.skipped'));
    }
  };

  const recent = state.log.slice(-5).reverse();
  const resultLabel = { done: t('tod.resultDone'), skip: t('tod.resultSkip'), next: t('tod.resultNext') };

  return (
    <div className="page page-game">
      <GameTopBar
        ctl={ctl}
        extra={
          state.phase === 'ready' ? (
            <button className="icon-btn" aria-label={t('game.editPlayers')} title={t('game.editPlayers')} onClick={() => dispatch({ type: 'edit' })}>
              👥
            </button>
          ) : null
        }
      />
      <RoomBar ctl={ctl} />

      <div className="game-stats">
        <span className="chip">{t('players.count', { n: players.length })}</span>
        <span className="chip chip-dim">{t('tod.rounds', { n: state.rounds })}</span>
      </div>

      <Wheel
        players={players}
        spin={state.spin}
        spinning={state.phase === 'spinning' || animating}
        highlightId={(state.phase === 'picked' || state.phase === 'prompt') && !animating ? state.selectedId : null}
        canSpin={state.phase === 'ready' && !animating}
        durationMs={duration}
        spinLabel={t('wheel.spin')}
        onSpin={spin}
        onSpinEnd={(id) => {
          finish();
          dispatch({ type: 'spinEnd', spinId: id });
        }}
      />

      <p className="wheel-hint">{state.phase === 'spinning' || animating ? t('wheel.spinning') : t('wheel.hint')}</p>

      {recent.length > 0 && (
        <div className="recent">
          <div className="section-label">{t('tod.recent')}</div>
          <ul>
            {recent.map((l, i) => (
              <li key={state.log.length - i}>
                <span className={`tag tag-${l.kind}`}>{l.kind === 'truth' ? t('tod.truthLabel') : t('tod.dareLabel')}</span>
                <span className="recent-name">{l.name}</span>
                <span className={`recent-res res-${l.result}`}>{l.result ? resultLabel[l.result] : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showPick && (
        <div className="overlay">
          <div className="result-card">
            <div className="your-turn">{t('tod.yourTurn')}</div>
            <div className="result-name pop-in">{selected!.name}</div>
            <div className="result-label">{t('tod.choose')}</div>
            <div className="tod-choices">
              <button className="tod-btn truth" onClick={() => choose('truth')}>
                <span className="tod-emoji">💬</span>
                {t('tod.truth')}
              </button>
              <button className="tod-btn dare" onClick={() => choose('dare')}>
                <span className="tod-emoji">🔥</span>
                {t('tod.dare')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrompt && (
        <div className="overlay">
          <div className={`result-card prompt-card kind-${state.prompt!.kind}`}>
            <div className="prompt-head">
              <span className={`tag tag-${state.prompt!.kind}`}>
                {state.prompt!.kind === 'truth' ? `💬 ${t('tod.truthLabel')}` : `🔥 ${t('tod.dareLabel')}`}
              </span>
              {state.prompt!.custom && <span className="tag">{t('tod.custom')}</span>}
            </div>
            <div className="prompt-player">{selected!.name}</div>
            <div className="prompt-text" key={promptText}>
              {promptText}
            </div>
            <div className="prompt-actions">
              <button className="btn btn-success btn-lg btn-block" onClick={() => resolve('done')}>
                {t('tod.done')}
              </button>
              <div className="row">
                <button className="btn btn-ghost" onClick={() => resolve('skip')}>
                  {t('tod.skip')}
                </button>
                <button className="btn btn-primary" onClick={() => resolve('next')}>
                  ⟳ {t('tod.again')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
