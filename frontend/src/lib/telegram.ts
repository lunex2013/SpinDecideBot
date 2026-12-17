// Thin, safe wrapper around the Telegram Web Apps API (https://core.telegram.org/bots/webapps).
// Every call is guarded so the app also runs in a normal browser (development / preview).

interface TgButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
  isVisible?: boolean;
}

interface TgWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name?: string; language_code?: string }; start_param?: string };
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  isExpanded: boolean;
  ready(): void;
  expand(): void;
  close(): void;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  setBottomBarColor?(c: string): void;
  disableVerticalSwipes?(): void;
  isVersionAtLeast?(v: string): boolean;
  openTelegramLink?(url: string): void;
  openLink?(url: string): void;
  BackButton: TgButton;
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

export const tg: TgWebApp | null = typeof window !== 'undefined' ? window.Telegram?.WebApp ?? null : null;

/** True only when the app runs inside Telegram with signed initData. */
export const inTelegram = !!tg && !!tg.initData;

const atLeast = (v: string) => !!tg?.isVersionAtLeast?.(v);

export function initTelegram() {
  if (!tg) return;
  try {
    tg.ready(); // tell Telegram the app is ready to be shown
    tg.expand(); // open at full height
    if (atLeast('6.1')) {
      tg.setHeaderColor?.('#45473c');
      tg.setBackgroundColor?.('#23251f');
    }
    if (atLeast('7.10')) tg.setBottomBarColor?.('#1d1f19');
    if (atLeast('7.7')) tg.disableVerticalSwipes?.(); // avoid closing the app while spinning on mobile
  } catch (e) {
    console.warn('Telegram init failed', e);
  }
}

export function getInitData(): string {
  return tg?.initData ?? '';
}

export function getStartParam(): string | null {
  const fromTg = tg?.initDataUnsafe?.start_param;
  if (fromTg) return fromTg;
  const url = new URL(window.location.href);
  return url.searchParams.get('startapp') || url.searchParams.get('tgWebAppStartParam');
}

export function telegramLanguage(): string | null {
  return tg?.initDataUnsafe?.user?.language_code ?? navigator.language ?? null;
}

let backHandler: (() => void) | null = null;
export function setBackButton(handler: (() => void) | null) {
  if (!tg || !atLeast('6.1')) return;
  if (backHandler) tg.BackButton.offClick(backHandler);
  backHandler = handler;
  if (handler) {
    tg.BackButton.onClick(handler);
    tg.BackButton.show();
  } else {
    tg.BackButton.hide();
  }
}

export const haptics = {
  enabled: true,
  impact(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' = 'light') {
    if (this.enabled && atLeast('6.1')) tg?.HapticFeedback?.impactOccurred(style);
  },
  notify(type: 'error' | 'success' | 'warning') {
    if (this.enabled && atLeast('6.1')) tg?.HapticFeedback?.notificationOccurred(type);
  },
  select() {
    if (this.enabled && atLeast('6.1')) tg?.HapticFeedback?.selectionChanged();
  },
};

export function openTelegramLink(url: string) {
  if (tg?.openTelegramLink && atLeast('6.1')) tg.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}
