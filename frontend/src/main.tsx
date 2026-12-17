import { StrictMode, Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/manrope/300.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import './styles/global.css';
import { App } from './App';
import { AppProvider } from './store/AppContext';
import { initTelegram } from './lib/telegram';

initTelegram(); // Telegram.WebApp.ready() + expand()

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(error);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="fatal">
          <div style={{ fontSize: 48 }}>😵</div>
          <p>Something went wrong / Что-то пошло не так / Nimadir xato ketdi</p>
          <button
            className="btn btn-primary"
            onClick={() => {
              try {
                Object.keys(localStorage).filter((k) => k.startsWith('spinbot.game.')).forEach((k) => localStorage.removeItem(k));
              } catch {
                /* ignore */
              }
              location.reload();
            }}
          >
            ⟳ Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AppProvider>
        <App />
      </AppProvider>
    </ErrorBoundary>
  </StrictMode>,
);
