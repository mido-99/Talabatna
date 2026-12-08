import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { strings } from '../shared/strings';
import { errorText } from './api';
import { OfflineBadge } from './OfflineBadge';
import { CreateScreen } from './screens/Create';
import { JoinScreen } from './screens/Join';
import { Tabs, type TabId } from './Tabs';
import { createSyncClient } from './sync';
import { applyTheme, saveTheme, watchSystemTheme } from './theme';
import { readFamilyLinkFromUrl, removeFamilyLinkFromUrl } from './familyLink';
import { getSetting, readSession, type Session, type Theme } from './db';
import { setHighlightItem } from './highlight';
import { AddPage } from './pages/Add';
import { CartPage } from './pages/Cart';
import { applyAppUpdate, type Pwa } from './pwa';
import { PwaPrompts } from './PwaPrompts';

const themeChoices: readonly { readonly id: Theme; readonly label: string }[] = [
  { id: 'system', label: strings.themeSystem },
  { id: 'light', label: strings.themeLight },
  { id: 'dark', label: strings.themeDark },
];

export function App({ pwa }: { readonly pwa: Pwa }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [joinLink] = useState<string | null>(readFamilyLinkFromUrl);
  const [activeTab, setActiveTab] = useState<TabId>('cart');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>('system');
  const client = useMemo(() => createSyncClient(), []);
  const syncState = useSyncExternalStore(client.subscribe, client.getState);

  useEffect(() => {
    let cancelled = false;
    void getSetting('theme').then((stored) => {
      if (cancelled) {
        return;
      }
      const resolved = stored ?? 'system';
      setTheme(resolved);
      applyTheme(resolved);
    });
    const stopWatching = watchSystemTheme();
    return () => {
      cancelled = true;
      stopWatching();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void readSession().then((stored) => {
      if (!cancelled) {
        setSession(stored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (session === undefined || session === null) {
      return;
    }
    removeFamilyLinkFromUrl();
  }, [session]);

  useEffect(() => {
    if (session === undefined || session === null) {
      return;
    }
    return client.start({ onSignedOut: () => setSession(null) });
  }, [client, session]);

  async function chooseTheme(next: Theme): Promise<void> {
    setTheme(next);
    try {
      await saveTheme(next);
      setSettingsError(null);
    } catch (caught) {
      setSettingsError(errorText(caught));
    }
  }

  if (session === undefined) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#1c2a5e] p-6 text-xl font-bold text-[#f7f1e3]">
        {strings.loading}
      </main>
    );
  }

  if (session === null) {
    return joinLink === null ? (
      <CreateScreen onJoined={setSession} />
    ) : (
      <JoinScreen link={joinLink} onJoined={setSession} />
    );
  }

  return (
    <div className="relative">
      <OfflineBadge client={client} />
      <PwaPrompts pwa={pwa} />
      {syncState.updateRequired ? (
        <UpdatePrompt onUpdate={() => applyAppUpdate(pwa, () => window.location.reload())} />
      ) : null}
      <Tabs
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenSettings={() => {
          setSettingsError(null);
          setSettingsOpen(true);
        }}
      >
        {activeTab === 'cart' ? (
          <CartPage onGoToAdd={() => setActiveTab('add')} />
        ) : (
          <AddPage
            onShowCart={(item) => {
              setHighlightItem(item);
              setActiveTab('cart');
            }}
          />
        )}
      </Tabs>
      {settingsOpen ? (
        <SettingsPanel
          theme={theme}
          error={settingsError}
          onTheme={chooseTheme}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  );
}

function UpdatePrompt({ onUpdate }: { readonly onUpdate: () => void }) {
  return (
    <div
      role="alert"
      className="fixed inset-x-4 bottom-24 z-30 rounded-2xl bg-[#e8a317] p-4 text-[#1c2a5e] shadow-lg"
    >
      <p className="text-base font-bold">{strings.updateRequired}</p>
      <button
        type="button"
        onClick={onUpdate}
        className="mt-2 w-full rounded-xl bg-[#1c2a5e] px-4 py-2 font-bold text-[#f7f1e3]"
      >
        {strings.updateNow}
      </button>
    </div>
  );
}

interface SettingsPanelProps {
  readonly theme: Theme;
  readonly error: string | null;
  readonly onTheme: (theme: Theme) => void;
  readonly onClose: () => void;
}

function SettingsPanel({ theme, error, onTheme, onClose }: SettingsPanelProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={strings.settings}
      className="fixed inset-0 z-40 flex items-end bg-black/40"
    >
      <div className="w-full rounded-t-3xl bg-[#f7f1e3] p-6 text-[#1c2a5e] dark:bg-[#16204a] dark:text-[#f7f1e3]">
        <h2 className="text-2xl font-black">{strings.settings}</h2>
        <p className="mt-4 text-base font-bold">{strings.theme}</p>
        <div role="group" aria-label={strings.theme} className="mt-2 grid grid-cols-3 gap-2">
          {themeChoices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              aria-pressed={choice.id === theme}
              onClick={() => onTheme(choice.id)}
              className={
                choice.id === theme
                  ? 'rounded-xl bg-[#b3261e] px-3 py-3 font-bold text-[#f7f1e3]'
                  : 'rounded-xl bg-white px-3 py-3 font-bold dark:bg-[#101733]'
              }
            >
              {choice.label}
            </button>
          ))}
        </div>
        {error !== null ? (
          <p role="alert" className="mt-3 text-base font-bold text-[#b3261e] dark:text-[#f2a19b]">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-[#1c2a5e] px-4 py-3 text-lg font-bold text-[#f7f1e3]"
        >
          {strings.close}
        </button>
      </div>
    </div>
  );
}
