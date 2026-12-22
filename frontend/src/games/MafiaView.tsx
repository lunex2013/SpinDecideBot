import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  isMafiaRole,
  MAFIA_MAX_PLAYERS,
  MAFIA_MIN_PLAYERS,
  roleCounts,
  type Action,
  type GameState,
  type MafiaRole,
  type NightStep,
  type Player,
} from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { Toggle } from '../components/ui';
import { PlayerEditor } from '../components/PlayerEditor';
import { Confetti } from '../components/Confetti';
import { GameTopBar, RoomBar, type GameController } from './GameView';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';
import type { TKey } from '../translations';

/**
 * «Мафия». Two modes share this view:
 *  - host (ctl.mode === 'local'): one phone, the game master marks everything;
 *  - online (ctl.mode === 'room'): the server sends this phone only its own view of the state.
 */

export const ROLE_ICON: Record<MafiaRole, string> = {
  civilian: '🙂',
  mafia: '🔫',
  don: '🎩',
  doctor: '💉',
  detective: '🔎',
};
const ROLE_ORDER: MafiaRole[] = ['don', 'mafia', 'doctor', 'detective', 'civilian'];
const DISCUSSION_OPTIONS = [60, 120, 180, 300];

type Ctl = GameController;

function useMafia(ctl: Ctl) {
  const app = useApp();
  const { state } = ctl;
  const online = ctl.mode === 'room';
  const myUid = ctl.room?.me?.id ?? null;
  const isHost = !online || (myUid !== null && ctl.room?.hostId === myUid);
  const act = (a: Action) => {
    const err = ctl.dispatch(a);
    if (err) {
      haptics.notify('error');
      sfx.error();
      app.toastError(err);
      return false;
    }
    return true;
  };
  const roleName = (r: MafiaRole | null | undefined) => (r ? app.t(`mafia.role.${r}` as TKey) : '');
  const name = (id: number | null | undefined) => state.players.find((p) => p.id === id)?.name ?? '—';
  return { ...app, state, online, isHost, act, roleName, name, myUid };
}

// ---------------------------------------------------------------- entry
export function MafiaView({ ctl }: { ctl: Ctl }) {
  const { state } = ctl;
  const body = (() => {
    switch (state.phase) {
      case 'setup':
        return ctl.mode === 'room' ? <Lobby ctl={ctl} /> : <HostSetup ctl={ctl} />;
      case 'reveal':
        return ctl.mode === 'room' ? <OnlineReveal ctl={ctl} /> : <HostReveal ctl={ctl} />;
      case 'night':
        return ctl.mode === 'room' ? <OnlineNight ctl={ctl} /> : <HostNight ctl={ctl} />;
      case 'morning':
        return <Morning ctl={ctl} />;
      case 'day':
        return <Day ctl={ctl} />;
      case 'vote':
        return ctl.mode === 'room' ? <OnlineVote ctl={ctl} /> : <HostVote ctl={ctl} />;
      case 'voteResult':
        return <VoteResult ctl={ctl} />;
      case 'over':
        return <GameOver ctl={ctl} />;
      default:
        return null;
    }
  })();
  return (
    <div className={`page page-mafia phase-${state.phase}`}>
      <GameTopBar ctl={ctl} />
      <RoomBar ctl={ctl} />
      {body}
    </div>
  );
}

// ---------------------------------------------------------------- shared pieces
export function RolesPreview({ n }: { n: number }) {
  const { t } = useApp();
  const ok = n >= MAFIA_MIN_PLAYERS && n <= MAFIA_MAX_PLAYERS;
  const counts = roleCounts(n);
  return (
    <section className="card mafia-roles-preview">
      <h3 className="card-title">🎭 {t('mafia.rolesInGame')}</h3>
      {ok ? (
        <div className="role-chips">
          {ROLE_ORDER.filter((r) => counts[r]).map((r) => (
            <span key={r} className={`role-chip role-${r}`}>
              {ROLE_ICON[r]} {t(`mafia.role.${r}` as TKey)} {counts[r]! > 1 && <b>×{counts[r]}</b>}
            </span>
          ))}
        </div>
      ) : (
        <p className="muted small">{t('mafia.needPlayers')}</p>
      )}
    </section>
  );
}

function Options({ ctl, editable }: { ctl: Ctl; editable: boolean }) {
  const { t, state, act } = useMafia(ctl);
  const opts = state.options ?? { revealRoles: false, discussionSec: 120 };
  return (
    <section className="card">
      <div className="setting-row">
        <div>
          <div className="setting-title">{t('mafia.optReveal')}</div>
          <div className="muted small">{t('mafia.optRevealDesc')}</div>
        </div>
        {editable ? (
          <Toggle checked={opts.revealRoles} label={t('mafia.optReveal')} onChange={(v) => act({ type: 'setOption', revealRoles: v })} />
        ) : (
          <span className="tag">{opts.revealRoles ? '✓' : '—'}</span>
        )}
      </div>
      <div className="setting-row column">
        <div className="setting-title">{t('mafia.optDiscussion')}</div>
        <div className="segmented">
          {DISCUSSION_OPTIONS.map((s) => (
            <button
              key={s}
              className={opts.discussionSec === s ? 'active' : ''}
              disabled={!editable}
              onClick={() => {
                sfx.click();
                act({ type: 'setOption', discussionSec: s });
              }}
            >
              {t('mafia.minutes', { n: s / 60 })}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Your role card (role, description, mafia allies). */
function RoleCard({ ctl, player }: { ctl: Ctl; player: Player }) {
  const { t, state, roleName } = useMafia(ctl);
  const role = player.role as MafiaRole;
  const allies = isMafiaRole(role) ? state.players.filter((p) => p.id !== player.id && isMafiaRole(p.role)) : [];
  return (
    <div className={`role-card role-${role}`}>
      <div className="muted small">{t('mafia.yourRole')}</div>
      <div className="role-icon" aria-hidden>
        {ROLE_ICON[role]}
      </div>
      <h2>{roleName(role)}</h2>
      <p className="muted">{t(`mafia.roleDesc.${role}` as TKey)}</p>
      {allies.length > 0 && (
        <div className="allies">
          <div className="section-label">{t('mafia.allies')}</div>
          {allies.map((a) => (
            <span key={a.id} className="role-chip role-mafia">
              {ROLE_ICON[a.role as MafiaRole]} {a.name} · {roleName(a.role)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Grid of player buttons used for every choice (night targets, votes). */
function PlayerGrid({
  players,
  selected,
  onPick,
  disabled,
  badge,
  showRoles,
}: {
  players: Player[];
  selected?: number | null;
  onPick?(id: number): void;
  disabled?(p: Player): boolean;
  badge?(p: Player): ReactNode;
  showRoles?: boolean;
}) {
  return (
    <div className="mafia-grid">
      {players.map((p) => {
        const off = p.out || (disabled ? disabled(p) : false);
        return (
          <button
            key={p.id}
            className={`mafia-player ${selected === p.id ? 'selected' : ''} ${p.out ? 'out' : ''}`}
            disabled={!onPick || off}
            onClick={() => {
              haptics.select();
              sfx.click();
              onPick?.(p.id);
            }}
          >
            <span className="mp-name">{p.name}</span>
            {showRoles && p.role && (
              <span className="mp-role">
                {ROLE_ICON[p.role]}
              </span>
            )}
            {badge?.(p)}
          </button>
        );
      })}
    </div>
  );
}

function HostSkip({ ctl, label }: { ctl: Ctl; label: TKey }) {
  const { t, isHost, online, act } = useMafia(ctl);
  if (!online || !isHost) return null;
  return (
    <button className="btn btn-ghost btn-block" onClick={() => act({ type: 'forceAdvance' })}>
      ⏭ {t(label)}
    </button>
  );
}

function SpectatorNote({ ctl }: { ctl: Ctl }) {
  const { t, state, online } = useMafia(ctl);
  if (!online || !state.me?.out) return null;
  return <div className="hint mafia-spectator">👻 {t('mafia.spectator')}</div>;
}

function MyChecks({ ctl }: { ctl: Ctl }) {
  const { t, state, online, name } = useMafia(ctl);
  if (!online || !state.checks?.length) return null;
  return (
    <section className="card mafia-checks">
      {state.checks.map((c, i) => (
        <div key={i} className="small">
          🔎 {t('mafia.night', { n: c.night })}: <b>{name(c.targetId)}</b> —{' '}
          {c.by === 'don' ? t(c.result ? 'mafia.isDetective' : 'mafia.notDetective') : t(c.result ? 'mafia.isMafia' : 'mafia.notMafia')}
        </div>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------- setup (host mode)
function HostSetup({ ctl }: { ctl: Ctl }) {
  const { t, state, act } = useMafia(ctl);
  const app = useApp();
  const [mode, setMode] = useState<'host' | 'online'>('host');
  const n = state.players.length;
  const ok = n >= MAFIA_MIN_PLAYERS && n <= MAFIA_MAX_PLAYERS;
  const start = () => {
    if (act({ type: 'start' })) {
      sfx.select();
      haptics.notify('success');
    }
  };
  return (
    <>
      <div className="setup-hero">
        <div className="hero-icon accent-violet">🕵️</div>
        <p className="muted">{t('game.mafia.desc')}</p>
      </div>
      <section className="card">
        <h3 className="card-title">{t('mafia.mode.title')}</h3>
        <div className="segmented">
          <button className={mode === 'host' ? 'active' : ''} onClick={() => setMode('host')}>
            🎙 {t('mafia.mode.host')}
          </button>
          <button className={mode === 'online' ? 'active' : ''} onClick={() => setMode('online')}>
            🌐 {t('mafia.mode.online')}
          </button>
        </div>
        <p className="muted small">{t(mode === 'host' ? 'mafia.mode.hostDesc' : 'mafia.mode.onlineDesc')}</p>
      </section>

      {mode === 'host' ? (
        <>
          <PlayerEditor
            players={state.players}
            onAdd={(name) => ctl.dispatch({ type: 'add', name })}
            onRemove={(id) => ctl.dispatch({ type: 'remove', id })}
            onRename={(id, name) => ctl.dispatch({ type: 'rename', id, name })}
          />
          <RolesPreview n={n} />
          <Options ctl={ctl} editable />
          <div className="sticky-actions">
            {!ok && <div className="hint">{t('mafia.needPlayers')}</div>}
            <button className="btn btn-primary btn-lg btn-block" disabled={!ok} onClick={start}>
              {t('players.start')} →
            </button>
          </div>
        </>
      ) : (
        <div className="online-box">
          <div className="online-head">
            <b>🌐 {t('online.title')}</b>
            <p className="muted small">{app.online.auth ? t('mafia.mode.onlineDesc') : t('online.onlyTelegram')}</p>
          </div>
          <button className="btn btn-primary btn-block" disabled={!app.online.auth || !ctl.onCreateRoom} onClick={ctl.onCreateRoom}>
            {t('online.create')}
          </button>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- lobby (online)
function Lobby({ ctl }: { ctl: Ctl }) {
  const { t, isHost, act, myUid } = useMafia(ctl);
  const members = ctl.room?.members ?? [];
  const n = members.length;
  const ok = n >= MAFIA_MIN_PLAYERS && n <= MAFIA_MAX_PLAYERS;
  return (
    <>
      <section className="card">
        <h3 className="card-title">
          👥 {t('mafia.membersTitle')} <span className="count-badge">{n}</span>
        </h3>
        <ul className="mafia-members">
          {members.map((m) => (
            <li key={m.id}>
              {m.name}
              {m.id === myUid && <span className="tag">{t('mafia.you')}</span>}
              {m.id === ctl.room?.hostId && <span className="tag">👑 {t('mafia.host')}</span>}
            </li>
          ))}
        </ul>
      </section>
      <RolesPreview n={n} />
      <Options ctl={ctl} editable={isHost} />
      <div className="sticky-actions">
        {!ok && <div className="hint">{t('mafia.needPlayers')}</div>}
        {isHost ? (
          <button
            className="btn btn-primary btn-lg btn-block"
            disabled={!ok}
            onClick={() => {
              if (act({ type: 'start' })) sfx.select();
            }}
          >
            {t('players.start')} →
          </button>
        ) : (
          <div className="hint">⏳ {t('mafia.waitHost')}</div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- role reveal
function HostReveal({ ctl }: { ctl: Ctl }) {
  const { t, state, act } = useMafia(ctl);
  const reveal = state.reveal ?? { index: 0, shown: false };
  const player = state.players[reveal.index];
  if (!player) return null;
  return (
    <div className="mafia-center">
      <div className="muted small">
        {reveal.index + 1} / {state.players.length}
      </div>
      {!reveal.shown ? (
        <div className="card pass-card">
          <div className="role-icon" aria-hidden>
            📱
          </div>
          <div className="muted">{t('mafia.pass')}</div>
          <h2>{player.name}</h2>
          <p className="muted small">{t('mafia.passHint')}</p>
          <button
            className="btn btn-primary btn-lg btn-block"
            onClick={() => {
              haptics.impact('medium');
              act({ type: 'revealShow' });
            }}
          >
            👁 {t('mafia.showRole')}
          </button>
        </div>
      ) : (
        <>
          <RoleCard ctl={ctl} player={player} />
          <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'revealNext' })}>
            🙈 {t('mafia.hideNext')}
          </button>
        </>
      )}
    </div>
  );
}

function OnlineReveal({ ctl }: { ctl: Ctl }) {
  const { t, state, act } = useMafia(ctl);
  const me = state.players.find((p) => p.id === state.me?.id);
  const ready = state.ready ?? [];
  const iAmReady = !!me && ready.includes(me.id);
  return (
    <div className="mafia-center">
      {me ? <RoleCard ctl={ctl} player={me} /> : <div className="hint">👻 {t('mafia.spectator')}</div>}
      {me && !iAmReady && (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'ready' })}>
          ✓ {t('mafia.gotIt')}
        </button>
      )}
      <div className="hint">⏳ {t('mafia.waitingOthers', { n: ready.length, total: state.players.length })}</div>
      <HostSkip ctl={ctl} label="mafia.skipWaiting" />
    </div>
  );
}

// ---------------------------------------------------------------- night (host mode)
const STEP_KIND: Record<NightStep, 'kill' | 'donCheck' | 'heal' | 'check'> = {
  mafia: 'kill',
  don: 'donCheck',
  doctor: 'heal',
  detective: 'check',
};
const STEP_PICK: Record<NightStep, TKey> = {
  mafia: 'mafia.pickVictim',
  don: 'mafia.pickDonCheck',
  doctor: 'mafia.pickHeal',
  detective: 'mafia.pickCheck',
};

function HostNight({ ctl }: { ctl: Ctl }) {
  const { t, state, act } = useMafia(ctl);
  const night = state.night!;
  const step = night.step as NightStep;
  const kind = STEP_KIND[step];
  const stepPlayers = state.players.filter((p) => (step === 'mafia' ? isMafiaRole(p.role) : p.role === step));
  const acting = stepPlayers.some((p) => !p.out);
  const actor = stepPlayers.find((p) => !p.out);
  const selected = kind === 'kill' ? night.kill : night[kind];
  const target = state.players.find((p) => p.id === selected);
  const doctorBlocked = step === 'doctor' && !!state.lastSelfHeal;

  let result: string | null = null;
  if (target && step === 'don') result = t(target.role === 'detective' ? 'mafia.isDetective' : 'mafia.notDetective');
  if (target && step === 'detective') result = t(isMafiaRole(target.role) ? 'mafia.isMafia' : 'mafia.notMafia');

  return (
    <>
      <div className="mafia-phase-head">
        <span className="phase-icon">🌙</span>
        <h2>{t('mafia.night', { n: state.round ?? 1 })}</h2>
      </div>
      <section className="card read-aloud">
        <div className="section-label">🎙 {t('mafia.readAloud')}</div>
        <p className="say">{t(`mafia.say.${step}` as TKey)}</p>
      </section>
      {acting ? (
        <section className="card">
          <h3 className="card-title">
            {ROLE_ICON[step === 'mafia' ? 'mafia' : step]} {t(STEP_PICK[step])}
          </h3>
          <PlayerGrid
            players={state.players.filter((p) => !p.out)}
            selected={selected}
            showRoles
            onPick={(id) => act({ type: 'pick', targetId: id })}
            disabled={(p) =>
              (kind === 'kill' && isMafiaRole(p.role)) ||
              ((kind === 'check' || kind === 'donCheck') && p.id === actor?.id) ||
              (doctorBlocked && p.role === 'doctor')
            }
          />
          {result && <div className={`check-result ${result === t('mafia.isMafia') || result === t('mafia.isDetective') ? 'yes' : 'no'}`}>{result}</div>}
          {step === 'don' && (
            <button className="btn btn-ghost btn-block" onClick={() => act({ type: 'pick', targetId: -1 })}>
              {t('mafia.noCheck')}
            </button>
          )}
        </section>
      ) : (
        <div className="hint">{t('mafia.roleOutNote')}</div>
      )}
      <div className="sticky-actions">
        <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'nightNext' })}>
          {t('mafia.next')} →
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- night (online)
function OnlineNight({ ctl }: { ctl: Ctl }) {
  const { t, state, act, name } = useMafia(ctl);
  const me = state.players.find((p) => p.id === state.me?.id);
  const night = state.night!;
  const role = me?.role ?? null;
  const pending = !!state.me?.pending;
  const living = state.players.filter((p) => !p.out);

  const sleeping = (
    <div className="card sleep-card">
      <div className="role-icon" aria-hidden>
        😴
      </div>
      <h2>{t('mafia.citySleeps')}</h2>
      <p className="muted">{t('mafia.citySleepsDesc')}</p>
    </div>
  );

  if (!me || me.out || !role || role === 'civilian') {
    return (
      <>
        <NightHead state={state} />
        <SpectatorNote ctl={ctl} />
        {sleeping}
        <HostSkip ctl={ctl} label="mafia.skipTurns" />
      </>
    );
  }

  const mafia = isMafiaRole(role);
  const myKill = night.mafiaVotes?.[me.id];
  const allyVotes = mafia
    ? Object.entries(night.mafiaVotes ?? {})
        .filter(([pid]) => Number(pid) !== me.id)
        .map(([pid, target]) => `${name(Number(pid))} → ${name(target)}`)
    : [];

  return (
    <>
      <NightHead state={state} />
      <RoleCardMini role={role} />
      {mafia && (
        <section className="card">
          <h3 className="card-title">🔫 {t('mafia.pickVictim')}</h3>
          <PlayerGrid
            players={living}
            selected={myKill ?? null}
            showRoles
            onPick={(id) => act({ type: 'nightAct', kind: 'kill', targetId: id })}
            disabled={(p) => isMafiaRole(p.role)}
          />
          {allyVotes.length > 0 && <p className="muted small">{t('mafia.allyVotes', { list: allyVotes.join(', ') })}</p>}
        </section>
      )}
      {role === 'don' && (
        <section className="card">
          <h3 className="card-title">🎩 {t('mafia.pickDonCheck')}</h3>
          {night.donCheck === null ? (
            <>
              <PlayerGrid
                players={living}
                showRoles
                onPick={(id) => act({ type: 'nightAct', kind: 'donCheck', targetId: id })}
                disabled={(p) => p.id === me.id || isMafiaRole(p.role)}
              />
              <button className="btn btn-ghost btn-block" onClick={() => act({ type: 'nightAct', kind: 'donCheck', targetId: -1 })}>
                {t('mafia.noCheck')}
              </button>
            </>
          ) : (
            <p className="muted">{night.donCheck === -1 ? t('mafia.noCheck') : t('mafia.chosen', { name: name(night.donCheck) })}</p>
          )}
        </section>
      )}
      {role === 'doctor' && (
        <section className="card">
          <h3 className="card-title">💉 {t('mafia.pickHeal')}</h3>
          {night.heal === null ? (
            <PlayerGrid
              players={living}
              onPick={(id) => act({ type: 'nightAct', kind: 'heal', targetId: id })}
              disabled={(p) => !!state.lastSelfHeal && p.id === me.id}
            />
          ) : (
            <p className="muted">{t('mafia.chosen', { name: name(night.heal) })}</p>
          )}
        </section>
      )}
      {role === 'detective' && (
        <section className="card">
          <h3 className="card-title">🔎 {t('mafia.pickCheck')}</h3>
          {night.check === null ? (
            <PlayerGrid players={living} onPick={(id) => act({ type: 'nightAct', kind: 'check', targetId: id })} disabled={(p) => p.id === me.id} />
          ) : (
            <p className="muted">{t('mafia.chosen', { name: name(night.check) })}</p>
          )}
        </section>
      )}
      <MyChecks ctl={ctl} />
      {!pending && <div className="hint">⏳ {t('mafia.waitNight')}</div>}
      <HostSkip ctl={ctl} label="mafia.skipTurns" />
    </>
  );
}

function NightHead({ state }: { state: GameState }) {
  const { t } = useApp();
  return (
    <div className="mafia-phase-head">
      <span className="phase-icon">🌙</span>
      <h2>{t('mafia.night', { n: state.round ?? 1 })}</h2>
    </div>
  );
}

function RoleCardMini({ role }: { role: MafiaRole }) {
  const { t } = useApp();
  return (
    <div className={`role-mini role-${role}`}>
      {ROLE_ICON[role]} <b>{t(`mafia.role.${role}` as TKey)}</b> · <span className="muted small">{t('mafia.yourMove')}</span>
    </div>
  );
}

// ---------------------------------------------------------------- morning / day
function Morning({ ctl }: { ctl: Ctl }) {
  const { t, state, act, isHost, roleName } = useMafia(ctl);
  const killed = state.players.find((p) => p.id === state.morning?.killedId);
  useEffect(() => {
    if (killed) sfx.eliminate();
    else sfx.pop();
  }, [killed]);
  return (
    <div className="mafia-center">
      <div className="mafia-phase-head">
        <span className="phase-icon">🌅</span>
        <h2>{t('mafia.morning')}</h2>
      </div>
      <div className="card result-card mafia-announce">
        {!ctl.room && <div className="section-label">🎙 {t('mafia.readAloud')}</div>}
        <p className="muted">{t('mafia.say.morning')}</p>
        <h2>{killed ? `💀 ${t('mafia.killed', { name: killed.name })}` : `🕊 ${t('mafia.nobodyDied')}`}</h2>
        {killed && state.options?.revealRoles && killed.role && <p>{t('mafia.wasRole', { role: roleName(killed.role) })}</p>}
      </div>
      <SpectatorNote ctl={ctl} />
      <AliveList ctl={ctl} />
      {isHost ? (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'toDay' })}>
          ☀️ {t('mafia.startDay')}
        </button>
      ) : (
        <div className="hint">⏳ {t('mafia.waitHostNext')}</div>
      )}
    </div>
  );
}

function useCountdown(endsAt: number | null | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  return endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
}

function Day({ ctl }: { ctl: Ctl }) {
  const { t, state, act, isHost } = useMafia(ctl);
  const left = useCountdown(state.day?.endsAt);
  const total = state.options?.discussionSec ?? 120;
  const [beeped, setBeeped] = useState(false);
  useEffect(() => {
    if (left === 0 && !beeped) {
      setBeeped(true);
      sfx.select();
      haptics.notify('warning');
    }
  }, [left, beeped]);
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className="mafia-center">
      <div className="mafia-phase-head">
        <span className="phase-icon">☀️</span>
        <h2>{t('mafia.day', { n: state.round ?? 1 })}</h2>
      </div>
      <div className="card timer-card">
        <div className="timer" style={{ ['--p' as string]: `${(left / total) * 100}%` }}>
          {left > 0 ? `${mm}:${ss}` : t('mafia.timeUp')}
        </div>
        <p className="muted">{t('mafia.discussion')}</p>
      </div>
      <SpectatorNote ctl={ctl} />
      <MyChecks ctl={ctl} />
      <AliveList ctl={ctl} />
      {isHost ? (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'startVote' })}>
          🗳 {t('mafia.toVote')}
        </button>
      ) : (
        <div className="hint">⏳ {t('mafia.waitHostNext')}</div>
      )}
    </div>
  );
}

function AliveList({ ctl }: { ctl: Ctl }) {
  const { t, state, online } = useMafia(ctl);
  const memberIds = new Set((ctl.room?.members ?? []).map((m) => m.id));
  const alive = state.players.filter((p) => !p.out).length;
  return (
    <section className="card">
      <h3 className="card-title">👥 {t('mafia.alive', { n: alive })}</h3>
      <PlayerGrid
        players={state.players}
        showRoles={!online || state.players.some((p) => p.role)}
        badge={(p) =>
          p.out ? (
            <span className="mp-badge">{t('mafia.out')}</span>
          ) : online && p.uid !== undefined && !memberIds.has(p.uid) ? (
            <span className="mp-badge">{t('mafia.offline')}</span>
          ) : null
        }
      />
    </section>
  );
}

// ---------------------------------------------------------------- vote
function HostVote({ ctl }: { ctl: Ctl }) {
  const { t, state, act } = useMafia(ctl);
  const living = state.players.filter((p) => !p.out);
  const [tally, setTally] = useState<Record<number, number>>({});
  const totalVotes = Object.values(tally).reduce((a, b) => a + b, 0);
  const bump = (id: number, d: number) => {
    haptics.select();
    setTally((tl) => ({ ...tl, [id]: Math.max(0, Math.min(living.length, (tl[id] ?? 0) + d)) }));
  };
  return (
    <>
      <div className="mafia-phase-head">
        <span className="phase-icon">🗳</span>
        <h2>{t('mafia.vote')}</h2>
      </div>
      <p className="muted small">{t('mafia.voteHostHint')}</p>
      <ul className="vote-list">
        {living.map((p) => (
          <li key={p.id} className="vote-row">
            <span className="vote-name">{p.name}</span>
            <div className="vote-ctrl">
              <button className="icon-btn" aria-label="−" onClick={() => bump(p.id, -1)}>
                −
              </button>
              <b className="vote-num">{tally[p.id] ?? 0}</b>
              <button className="icon-btn" aria-label="+" onClick={() => bump(p.id, 1)}>
                +
              </button>
              <button className="icon-btn danger" aria-label={`✕ ${p.name}`} onClick={() => act({ type: 'voteResolve', outId: p.id })}>
                ✕
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="sticky-actions">
        <button className="btn btn-primary btn-lg btn-block" disabled={totalVotes === 0} onClick={() => act({ type: 'voteResolve', tally })}>
          {t('mafia.resolveVote')}
        </button>
        <button className="btn btn-ghost btn-block" onClick={() => act({ type: 'voteResolve', outId: null })}>
          {t('mafia.nobodyOut')}
        </button>
      </div>
    </>
  );
}

function OnlineVote({ ctl }: { ctl: Ctl }) {
  const { t, state, act, name } = useMafia(ctl);
  const votes = state.day?.votes ?? {};
  const me = state.players.find((p) => p.id === state.me?.id);
  const living = state.players.filter((p) => !p.out);
  const voted = Object.keys(votes).length;
  const myVote = me ? votes[me.id] : undefined;
  const counts = useMemo(() => {
    const c: Record<number, number> = {};
    for (const v of Object.values(votes)) if (v !== null && v !== undefined) c[v] = (c[v] ?? 0) + 1;
    return c;
  }, [votes]);
  return (
    <>
      <div className="mafia-phase-head">
        <span className="phase-icon">🗳</span>
        <h2>{t('mafia.vote')}</h2>
      </div>
      <SpectatorNote ctl={ctl} />
      {me && !me.out && (
        <section className="card">
          <h3 className="card-title">{t('mafia.voteFor')}</h3>
          <PlayerGrid
            players={living}
            selected={myVote ?? null}
            onPick={myVote === undefined ? (id) => act({ type: 'vote', targetId: id }) : undefined}
            disabled={(p) => p.id === me.id}
            badge={(p) => (counts[p.id] ? <span className="mp-badge">🗳 {counts[p.id]}</span> : null)}
          />
          {myVote === undefined ? (
            <button className="btn btn-ghost btn-block" onClick={() => act({ type: 'vote', targetId: null })}>
              {t('mafia.abstain')}
            </button>
          ) : (
            <p className="muted">{myVote === null ? t('mafia.youAbstained') : t('mafia.youVoted', { name: name(myVote) })}</p>
          )}
        </section>
      )}
      <div className="hint">⏳ {t('mafia.votedCount', { n: voted, total: living.length })}</div>
      <HostSkip ctl={ctl} label="mafia.resolveNow" />
    </>
  );
}

function VoteResult({ ctl }: { ctl: Ctl }) {
  const { t, state, act, isHost, roleName } = useMafia(ctl);
  const out = state.players.find((p) => p.id === state.lastVote?.outId);
  useEffect(() => {
    if (out) sfx.eliminate();
  }, [out]);
  return (
    <div className="mafia-center">
      <div className="card result-card mafia-announce">
        <div className="role-icon" aria-hidden>
          {out ? '⚖️' : '🤝'}
        </div>
        <h2>{out ? t('mafia.voteOut', { name: out.name }) : t('mafia.voteTie')}</h2>
        {out && state.options?.revealRoles && out.role && <p>{t('mafia.wasRole', { role: roleName(out.role) })}</p>}
      </div>
      <SpectatorNote ctl={ctl} />
      {isHost ? (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'nextNight' })}>
          🌙 {t('mafia.toNight')}
        </button>
      ) : (
        <div className="hint">⏳ {t('mafia.waitHostNext')}</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- game over
function GameOver({ ctl }: { ctl: Ctl }) {
  const { t, state, act, isHost, roleName, name, settings } = useMafia(ctl);
  const town = state.winner === 'town';
  useEffect(() => {
    sfx.win();
    haptics.notify('success');
  }, []);
  const yes = (c: { result: boolean } | null, kind: 'don' | 'check') =>
    c ? t(kind === 'don' ? (c.result ? 'mafia.isDetective' : 'mafia.notDetective') : c.result ? 'mafia.isMafia' : 'mafia.notMafia') : '';
  return (
    <>
      {settings.confetti && <Confetti fireKey={state.sessionId} />}
      <div className={`card result-card mafia-winner ${town ? 'town' : 'mafia'}`}>
        <div className="role-icon" aria-hidden>
          {town ? '🏙' : '🕵️'}
        </div>
        <h2>{t(town ? 'mafia.win.town' : 'mafia.win.mafia')}</h2>
        <p className="muted">{t(town ? 'mafia.win.townDesc' : 'mafia.win.mafiaDesc')}</p>
      </div>
      <section className="card">
        <h3 className="card-title">🎭 {t('mafia.allRoles')}</h3>
        <ul className="mafia-roles-list">
          {state.players.map((p) => (
            <li key={p.id} className={p.out ? 'out' : ''}>
              <span>{p.name}</span>
              <span className={`role-chip role-${p.role}`}>
                {p.role && ROLE_ICON[p.role]} {roleName(p.role)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h3 className="card-title">📜 {t('mafia.gameHistory')}</h3>
        <ol className="mafia-history">
          {(state.history ?? []).map((h) => (
            <li key={h.night}>
              <b>{t('mafia.night', { n: h.night })}</b>
              <div className="small">
                {h.killedId !== null
                  ? `💀 ${t('mafia.h.killed', { name: name(h.killedId) })}`
                  : h.saved
                    ? `💉 ${t('mafia.h.saved', { name: name(h.kill) })}`
                    : `🕊 ${t('mafia.h.nobody')}`}
              </div>
              {h.donCheck && <div className="small">🎩 {t('mafia.h.don', { name: name(h.donCheck.targetId), result: yes(h.donCheck, 'don') })}</div>}
              {h.check && <div className="small">🔎 {t('mafia.h.check', { name: name(h.check.targetId), result: yes(h.check, 'check') })}</div>}
              {h.voted && (
                <div className="small">
                  🗳 {h.voteOutId !== null ? t('mafia.h.vote', { name: name(h.voteOutId) }) : t('mafia.h.voteNone')}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
      {isHost && (
        <div className="sticky-actions">
          <button className="btn btn-primary btn-lg btn-block" onClick={() => act({ type: 'restart' })}>
            ⟳ {t('game.restart')}
          </button>
        </div>
      )}
    </>
  );
}
