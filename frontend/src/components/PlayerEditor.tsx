import { useRef, useState } from 'react';
import { MAX_NAME_LENGTH, validateName, type EngineError, type Player } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/telegram';
import { colorIndex, WHEEL_COLORS } from './Wheel';

interface Props {
  players: Player[];
  onAdd(name: string): EngineError | null;
  onRemove(id: number): void;
  onRename(id: number, name: string): EngineError | null;
}

const errKey = {
  empty: 'errors.empty',
  duplicate: 'errors.duplicate',
  tooLong: 'errors.tooLong',
  tooMany: 'errors.tooMany',
} as const;

export function PlayerEditor({ players, onAdd, onRemove, onRename }: Props) {
  const { t, toastError } = useApp();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const showErr = (e: EngineError | null, set: (s: string | null) => void) => {
    if (!e) return false;
    haptics.notify('error');
    sfx.error();
    if (e in errKey) set(t(errKey[e as keyof typeof errKey]));
    else toastError(e);
    return true;
  };

  const add = () => {
    const local = validateName(players, name);
    if (showErr(local, setError)) return;
    if (showErr(onAdd(name), setError)) return;
    sfx.pop();
    haptics.impact('light');
    setName('');
    setError(null);
    inputRef.current?.focus();
  };

  const saveEdit = () => {
    if (editId === null) return;
    const local = validateName(players, editName, editId);
    if (showErr(local, setEditError)) return;
    if (showErr(onRename(editId, editName), setEditError)) return;
    setEditId(null);
    setEditError(null);
  };

  return (
    <div className="player-editor">
      <form
        className="add-row"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          ref={inputRef}
          className={`input ${error ? 'invalid' : ''}`}
          value={name}
          maxLength={MAX_NAME_LENGTH + 5}
          placeholder={t('players.placeholder')}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          enterKeyHint="done"
          aria-label={t('players.placeholder')}
        />
        <button type="submit" className="btn btn-primary add-btn">
          <span aria-hidden>＋</span> {t('players.add')}
        </button>
      </form>
      {error && <div className="field-error">{error}</div>}

      <div className="players-head">
        <span>{t('players.title')}</span>
        <span className="count-badge">{t('players.count', { n: players.length })}</span>
      </div>

      {players.length === 0 ? (
        <div className="empty-state">{t('players.empty')}</div>
      ) : (
        <ul className="player-list">
          {players.map((p, i) => (
            <li key={p.id} className="player-item">
              <span className="player-dot" style={{ background: WHEEL_COLORS[colorIndex(i, players.length)][0] }} />
              {editId === p.id ? (
                <form
                  className="edit-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit();
                  }}
                >
                  <input
                    autoFocus
                    className={`input input-sm ${editError ? 'invalid' : ''}`}
                    value={editName}
                    maxLength={MAX_NAME_LENGTH + 5}
                    aria-label={t('players.editTitle')}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      setEditError(null);
                    }}
                  />
                  <button type="submit" className="icon-btn ok" aria-label={t('common.save')}>
                    ✓
                  </button>
                  <button type="button" className="icon-btn" aria-label={t('common.cancel')} onClick={() => setEditId(null)}>
                    ✕
                  </button>
                  {editError && <div className="field-error inline">{editError}</div>}
                </form>
              ) : (
                <>
                  <span className="player-name">{p.name}</span>
                  <button
                    className="icon-btn"
                    aria-label={`${t('common.edit')} ${p.name}`}
                    onClick={() => {
                      setEditId(p.id);
                      setEditName(p.name);
                      setEditError(null);
                    }}
                  >
                    ✏️
                  </button>
                  <button
                    className="icon-btn danger"
                    aria-label={`${t('common.delete')} ${p.name}`}
                    onClick={() => {
                      sfx.click();
                      haptics.impact('light');
                      onRemove(p.id);
                    }}
                  >
                    🗑
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
