import { useEffect, useState } from 'react';
import type { Action } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { TopBar } from '../components/ui';
import { GameView } from '../games/GameView';
import type { RoomSnapshot } from '../games/roomClient';

/** Online room: join form, then the shared game synced over WebSocket. */
export function RoomPage({ code: initialCode }: { code?: string }) {
  const { t, getRoom, toastError, back } = useApp();
  const room = getRoom();
  const [snap, setSnap] = useState<RoomSnapshot | null>(room?.snap ?? null);
  const [code, setCode] = useState(initialCode ?? '');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!room) return;
    const un1 = room.subscribe(setSnap);
    const un2 = room.onError((c) => {
      setJoining(false);
      toastError(c);
    });
    if (initialCode && room.snap.code !== initialCode.toUpperCase()) {
      setJoining(true);
      room.join(initialCode);
    }
    return () => {
      un1();
      un2();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  useEffect(() => {
    if (snap?.state) setJoining(false);
  }, [snap?.state]);

  if (!room) {
    return (
      <div className="page">
        <TopBar title={t('online.title')} />
        <div className="card">
          <p>{t('online.onlyTelegram')}</p>
        </div>
      </div>
    );
  }

  if (snap?.state && snap.code) {
    return (
      <GameView
        ctl={{
          state: snap.state,
          dispatch: (a: Action) => {
            room.action(a);
            return null;
          },
          mode: 'room',
          room: snap,
          onLeaveRoom: () => room.leave(),
        }}
      />
    );
  }

  const submit = () => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(c)) return toastError('badCodeLocal');
    setJoining(true);
    room.join(c);
  };

  return (
    <div className="page page-room">
      <TopBar title={t('online.title')} onBack={back} />
      <div className="card join-card">
        <div className="hero-icon accent-violet">🌐</div>
        <p className="muted">{t('online.desc')}</p>
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            className="input code-input"
            value={code}
            maxLength={5}
            autoCapitalize="characters"
            placeholder={t('online.codePlaceholder')}
            aria-label={t('online.codePlaceholder')}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
          <button className="btn btn-primary" type="submit" disabled={joining}>
            {joining ? t('online.connecting') : t('online.join')}
          </button>
        </form>
        {snap && snap.status !== 'idle' && snap.status !== 'open' && <p className="muted small">{t('online.connecting')}</p>}
      </div>
    </div>
  );
}
