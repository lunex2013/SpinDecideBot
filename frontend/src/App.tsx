import { useEffect } from 'react';
import { useApp } from './store/AppContext';
import { ConfirmDialog, Toasts } from './components/ui';
import { LanguagePage } from './pages/LanguagePage';
import { HomePage } from './pages/HomePage';
import { LocalGamePage } from './pages/LocalGamePage';
import { RoomPage } from './pages/RoomPage';
import { HelpPage } from './pages/HelpPage';
import { SettingsPage } from './pages/SettingsPage';
import { HistoryPage } from './pages/HistoryPage';
import { PromptsPage } from './pages/PromptsPage';
import { setBackButton } from './lib/telegram';

export function App() {
  const { route, direction, back, confirmReq, closeConfirm } = useApp();

  // Telegram's native back button mirrors our navigation stack.
  useEffect(() => {
    if (route.name === 'home' || route.name === 'lang') setBackButton(null);
    else setBackButton(() => (confirmReq ? closeConfirm(false) : back()));
    return () => setBackButton(null);
  }, [route, back, confirmReq, closeConfirm]);

  const key = route.name === 'game' ? `game-${route.game}` : route.name;
  let page;
  switch (route.name) {
    case 'lang':
      page = <LanguagePage />;
      break;
    case 'home':
      page = <HomePage />;
      break;
    case 'game':
      page = <LocalGamePage game={route.game} />;
      break;
    case 'room':
      page = <RoomPage code={route.code} />;
      break;
    case 'help':
      page = <HelpPage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'history':
      page = <HistoryPage />;
      break;
    case 'prompts':
      page = <PromptsPage />;
      break;
  }

  return (
    <div className="app">
      <div className="bg-orbs" aria-hidden>
        <span className="orb o1" />
        <span className="orb o2" />
        <span className="orb o3" />
      </div>
      <main key={key} className={`route route-${direction}`}>
        {page}
      </main>
      <Toasts />
      <ConfirmDialog />
    </div>
  );
}
