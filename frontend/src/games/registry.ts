import type { GameId } from '@spin-bot/shared';
import type { TKey } from '../translations';

/**
 * UI registry of games shown on the home screen.
 * To add a new game: add its rules to shared/engine.js (GAMES + reducer phases),
 * create a <NewGameView/> in this folder, register it here and in GameView.tsx,
 * and add its texts to translations (en/ru/uz).
 */
export interface GameMeta {
  id: GameId;
  icon: string;
  titleKey: TKey;
  descKey: TKey;
  accent: string;
  /** Players label on the home card. */
  playersKey: TKey;
}

export const GAME_LIST: GameMeta[] = [
  { id: 'eliminate', icon: '🎡', titleKey: 'game.eliminate.title', descKey: 'game.eliminate.desc', accent: 'violet', playersKey: 'home.players' },
  { id: 'tod', icon: '🔥', titleKey: 'game.tod.title', descKey: 'game.tod.desc', accent: 'pink', playersKey: 'home.players' },
  { id: 'mafia', icon: '🕵️', titleKey: 'game.mafia.title', descKey: 'game.mafia.desc', accent: 'violet', playersKey: 'home.playersMafia' },
];

export const gameMeta = (id: GameId) => GAME_LIST.find((g) => g.id === id)!;
