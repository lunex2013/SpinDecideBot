import type { GameId } from '@spin-bot/shared';
import { useApp } from '../store/AppContext';
import { useLocalGame } from '../games/useLocalGame';
import { GameView } from '../games/GameView';

export function LocalGamePage({ game }: { game: GameId }) {
  const { getRoom, navigate } = useApp();
  const { state, dispatch } = useLocalGame(game);
  return (
    <GameView
      ctl={{
        state,
        dispatch,
        mode: 'local',
        onCreateRoom: () => {
          const room = getRoom();
          if (!room) return;
          room.create(game, state.players.map((p) => p.name));
          navigate({ name: 'room' }, { replace: true });
        },
      }}
    />
  );
}
