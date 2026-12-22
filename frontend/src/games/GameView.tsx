import { useEffect, useRef, useState, type ReactNode } from 'react';
import { activePlayers, MIN_PLAYERS, type Action, type EngineError, type GameState } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { TopBar } from '../components/ui';
import { PlayerEditor } from '../components/PlayerEditor';
import { gameMeta } from './registry';
import { EliminateView } from './EliminateView';
import { TruthOrDareView } from './TruthOrDareView';
import { MafiaView } from './MafiaView';
import type { RoomSnapshot } from './roomClient';
import { sfx } from '../lib/sound';
import { haptics, openTelegramLink } from '../lib/telegram';

export interface GameController {
  state: GameState;
  /** Local games return the engine error synchronously; rooms report errors via toasts. */
  dispatch(action: Action): EngineError | null;
  mode: 'local' | 'room';
  room?: RoomSnapshot;
  onCreateRoom?(): void;
  onLeaveRoom?(): void;
}

export const SPIN_MS = { fast: 2800, normal: 5000, slow: 7500 } as const;

export function useSpinDuration() {
  const { settings } = useApp();
  return settings.animations ? SPIN_MS[settings.spinSpeed] : 450;
}

/**
 * Tracks whether the local wheel animation for the current spin is still running, so result
 * overlays wait for the wheel to stop (important in rooms, where another phone may finish first).
 */
export function useSpinAnimation(state: GameState) {
  const [animatingId, setAnimatingId] = useState<number | null>(null);
  const seen = useRef<number | null>(state.phase === 'spinning' ? null : state.spin?.id ?? null);
  useEffect(() => {
    if (state.phase === 'spinning' && state.spin && seen.current !== state.spin.id) {
      seen.current = state.spin.id;
      setAnimatingId(state.spin.id);
    }
  }, [state.phase, state.spin]);
  return { animating: animatingId !== null, finish: () => setAnimatingId(null) };
}

export function GameView({ ctl }: { ctl: GameController }) {
  const { state } = ctl;
  const { recordGame } = useApp();

  // Save the game to history whenever a round finishes.
  const lastRecorded = useRef(`${state.sessionId}:${state.rounds}`);
  useEffect(() => {
    const key = `${state.sessionId}:${state.rounds}`;
    if (key !== lastRecorded.current && state.rounds > 0) recordGame(state);
    lastRecorded.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.sessionId, state.rounds, state.phase]);

  if (state.game === 'mafia') return <MafiaView ctl={ctl} />;
  if (state.phase === 'setup') return <SetupView ctl={ctl} />;
  if (state.game === 'eliminate') return <EliminateView ctl={ctl} />;
  return <TruthOrDareView ctl={ctl} />;
}

export function GameTopBar({ ctl, extra }: { ctl: GameController; extra?: ReactNode }) {
  const { t, confirm, back, online } = useApp();
  const meta = gameMeta(ctl.state.game);
  const restart = async () => {
    const ok = await confirm({ title: t('game.restartTitle'), text: t('game.restartText'), confirmLabel: t('game.restart'), danger: true });
    if (ok) {
      haptics.notify('warning');
      ctl.dispatch({ type: 'restart' });
    }
  };
  const onBack = async () => {
    if (ctl.mode === 'room') {
      const ok = await confirm({ title: t('online.leaveTitle'), text: t('online.leaveText'), confirmLabel: t('online.leave') });
      if (!ok) return;
      ctl.onLeaveRoom?.();
    }
    back();
  };
  return (
    <TopBar
      onBack={onBack}
      title={
        <span className="game-title">
          <span aria-hidden>{meta.icon}</span> {t(meta.titleKey)}
        </span>
      }
      right={
        <>
          {extra}
          {ctl.mode === 'local' && ctl.onCreateRoom && online.auth && ctl.state.phase === 'ready' && (
            <button className="icon-btn" aria-label={t('online.create')} title={t('online.create')} onClick={ctl.onCreateRoom}>
              🌐
            </button>
          )}
          {ctl.state.phase !== 'setup' && (
            <button className="icon-btn" aria-label={t('game.restart')} title={t('game.restart')} onClick={restart} disabled={ctl.state.phase === 'spinning'}>
              ⟳
            </button>
          )}
        </>
      }
    />
  );
}

export function RoomBar({ ctl }: { ctl: GameController }) {
  const { t, online, toast } = useApp();
  const room = ctl.room;
  if (ctl.mode !== 'room' || !room?.code) return null;
  const invite = () => {
    const code = room.code!;
    const link = online.shortName
      ? `https://t.me/${online.botUsername}/${online.shortName}?startapp=room_${code}`
      : `https://t.me/${online.botUsername}?start=room_${code}`;
    const text = t('online.shareText', { code });
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    try {
      void navigator.clipboard?.writeText(`${text}\n${link}`).then(() => toast(t('online.copied'), 'success')).catch(() => {});
    } catch {
      /* clipboard not available */
    }
    openTelegramLink(share);
  };
  const statusText =
    room.status === 'open' ? t('online.members', { n: room.members.length }) : room.status === 'reconnecting' ? t('online.reconnecting') : t('online.connecting');
  return (
    <div className="room-bar">
      <div className="room-code">
        <span className={`dot ${room.status === 'open' ? 'live' : ''}`} />
        {t('online.room', { code: room.code })}
        <small>{statusText}</small>
      </div>
      <button className="btn btn-sm btn-ghost" onClick={invite}>
        ✉️ {t('online.invite')}
      </button>
    </div>
  );
}

function SetupView({ ctl }: { ctl: GameController }) {
  const { t, online, toastError } = useApp();
  const { state, dispatch } = ctl;
  const meta = gameMeta(state.game);
  const enough = activePlayers(state).length >= MIN_PLAYERS;
  const resumed = state.rounds > 0;

  const start = () => {
    const err = dispatch({ type: 'start' });
    if (err) return toastError(err);
    sfx.select();
    haptics.notify('success');
  };

  return (
    <div className="page page-setup">
      <GameTopBar ctl={ctl} />
      <RoomBar ctl={ctl} />
      <div className="setup-hero">
        <div className={`hero-icon accent-${meta.accent}`}>{meta.icon}</div>
        <p className="muted">{t(meta.descKey)}</p>
      </div>

      <PlayerEditor
        players={state.players}
        onAdd={(name) => dispatch({ type: 'add', name })}
        onRemove={(id) => dispatch({ type: 'remove', id })}
        onRename={(id, name) => dispatch({ type: 'rename', id, name })}
      />

      <div className="sticky-actions">
        {!enough && <div className="hint">{t('players.min')}</div>}
        <button className="btn btn-primary btn-lg btn-block" disabled={!enough} onClick={start}>
          {resumed ? t('players.continue') : t('players.start')} →
        </button>
        {ctl.mode === 'local' && ctl.onCreateRoom && (
          <div className="online-box">
            <div className="online-head">
              <b>🌐 {t('online.title')}</b>
              <p className="muted small">{online.auth ? t('online.desc') : t('online.onlyTelegram')}</p>
            </div>
            <button className="btn btn-ghost btn-block" disabled={!online.auth} onClick={ctl.onCreateRoom}>
              {t('online.create')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
