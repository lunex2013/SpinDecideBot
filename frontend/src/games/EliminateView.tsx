import { useEffect, useMemo } from 'react';
import { activePlayers } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { Wheel } from '../components/Wheel';
import { Confetti } from '../components/Confetti';
import { GameTopBar, RoomBar, useSpinAnimation, useSpinDuration, type GameController } from './GameView';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';

export function EliminateView({ ctl }: { ctl: GameController }) {
  const { t, toastError, home } = useApp();
  const { state, dispatch } = ctl;
  const active = useMemo(() => activePlayers(state), [state]);
  const out = state.eliminated.map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
  const duration = useSpinDuration();
  const { animating, finish } = useSpinAnimation(state);
  const selected = state.players.find((p) => p.id === state.selectedId);
  const winner = state.players.find((p) => p.id === state.winnerId);
  const showResult = state.phase === 'result' && !animating && !!selected;

  useEffect(() => {
    if (showResult) {
      sfx.eliminate();
      haptics.notify('warning');
    }
  }, [showResult]);

  const spin = () => {
    const err = dispatch({ type: 'spin' });
    if (err) toastError(err);
  };

  const editPlayers = () => dispatch({ type: 'edit' });

  if (state.phase === 'winner' && winner) {
    return <WinnerScreen ctl={ctl} name={winner.name} outNames={out.map((p) => p!.name)} onMenu={home} />;
  }

  return (
    <div className="page page-game">
      <GameTopBar
        ctl={ctl}
        extra={
          state.eliminated.length === 0 && state.phase === 'ready' ? (
            <button className="icon-btn" aria-label={t('game.editPlayers')} title={t('game.editPlayers')} onClick={editPlayers}>
              👥
            </button>
          ) : null
        }
      />
      <RoomBar ctl={ctl} />

      <div className="game-stats">
        <span className="chip">{t('wheel.left', { n: active.length })}</span>
        <span className="chip chip-dim">{t('wheel.out', { n: out.length })}</span>
      </div>

      <Wheel
        players={active}
        spin={state.spin}
        spinning={state.phase === 'spinning' || animating}
        highlightId={state.phase === 'result' && !animating ? state.selectedId : null}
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

      {out.length > 0 && (
        <div className="out-list">
          <div className="section-label">{t('elim.order')}</div>
          <div className="chips">
            {out.map((p, i) => (
              <span key={p!.id} className="chip chip-out">
                {i + 1}. {p!.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {showResult && (
        <div className="overlay">
          <div className="result-card eliminate-card">
            <div className="result-label">{t('elim.selected')}</div>
            <div className="result-name shatter">{selected!.name}</div>
            <div className="stamp">{t('elim.out')}</div>
            <button
              className="btn btn-primary btn-lg btn-block"
              onClick={() => {
                sfx.click();
                dispatch({ type: 'continue' });
              }}
            >
              {t('elim.continue')} →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function WinnerScreen({ ctl, name, outNames, onMenu }: { ctl: GameController; name: string; outNames: string[]; onMenu(): void }) {
  const { t, settings } = useApp();
  useEffect(() => {
    sfx.win();
    haptics.notify('success');
  }, []);
  return (
    <div className="page page-winner">
      {settings.confetti && <Confetti fireKey={ctl.state.sessionId} />}
      <RoomBar ctl={ctl} />
      <div className="winner-wrap">
        <div className="trophy" aria-hidden>
          🏆
        </div>
        <div className="winner-title">{t('winner.title')}</div>
        <div className="winner-name">{name}</div>
        <p className="muted">{t('winner.congrats')}</p>
        <p className="muted small">{t('winner.rounds', { n: ctl.state.rounds })}</p>
        {outNames.length > 0 && (
          <div className="out-list center">
            <div className="section-label">{t('elim.order')}</div>
            <div className="chips">
              {outNames.map((n, i) => (
                <span key={i} className="chip chip-out">
                  {i + 1}. {n}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="winner-actions">
          <button
            className="btn btn-primary btn-lg btn-block"
            onClick={() => {
              sfx.click();
              ctl.dispatch({ type: 'restart' });
            }}
          >
            ⟳ {t('winner.again')}
          </button>
          <button
            className="btn btn-ghost btn-lg btn-block"
            onClick={() => {
              sfx.click();
              ctl.onLeaveRoom?.();
              onMenu();
            }}
          >
            🏠 {t('winner.menu')}
          </button>
        </div>
      </div>
    </div>
  );
}
