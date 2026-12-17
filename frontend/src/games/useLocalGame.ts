import { useCallback, useRef, useState } from 'react';
import { createGame, isValidState, reduce, type Action, type EngineError, type GameId, type GameState } from '@spin-bot/shared';
import { load, save } from '../lib/storage';

/** Local (single device) game: the engine runs in the browser, state is persisted in localStorage. */
export function useLocalGame(game: GameId) {
  const [state, setState] = useState<GameState>(() => {
    const saved = load<unknown>(`game.${game}`, null);
    if (isValidState(saved) && saved.game === game) return saved;
    const names = load<string[]>(`players.${game}`, load<string[]>('players.last', []));
    return createGame(game, names);
  });
  const ref = useRef(state);
  ref.current = state;

  const dispatch = useCallback(
    (action: Action): EngineError | null => {
      const r = reduce(ref.current, action);
      if (r.error) return r.error;
      ref.current = r.state;
      setState(r.state);
      save(`game.${game}`, r.state);
      const names = r.state.players.map((p) => p.name);
      save(`players.${game}`, names);
      save('players.last', names);
      return null;
    },
    [game],
  );

  return { state, dispatch };
}
