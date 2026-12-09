import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { strings } from '../shared/strings';
import { ApiError, errorText, leaveFamily as requestLeaveFamily } from './api';
import { OfflineBadge } from './OfflineBadge';
import { CreateScreen } from './screens/Create';
import { JoinScreen } from './screens/Join';
import { Tabs, type TabId } from './Tabs';
import { createSyncClient } from './sync';
import { applyTheme, saveTheme, watchSystemTheme } from './theme';
import { readFamilyLinkFromUrl, removeFamilyLinkFromUrl } from './familyLink';
import { deleteLocalDatabase, getSetting, readSession, type Session, type Theme } from './db';
import { failureName, withTimeout } from './timeout';
import { guardRoot } from './backStack';
import { Toast } from './components/Toast';
import { setHighlightItem } from './highlight';
import { getPending, removeUndoWindowMs, subscribePending, undoRemove } from './pendingRemove';
import { useBackLayer } from './useBackLayer';
import { AddPage } from './pages/Add';
import { CartPage } from './pages/Cart';
import { applyAppUpdate, type Pwa } from './pwa';
import { PwaPrompts } from './PwaPrompts';
import { SettingsPage } from './pages/Settings';

const sessionReadTimeout = 5_000;

export function App({ pwa }: { readonly pwa: Pwa }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [startFailure, setStartFailure] = useState<string | null>(null);
  const [joinLink, setJoinLink] = useState<string | null>(readFamilyLinkFromUrl);
  const [activeTab, setActiveTab] = useState<TabId>('cart');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>('system');
  const [exitHint, setExitHint] = useState(0);
  const client = useMemo(() => createSyncClient(), []);
  const syncState = useSyncExternalStore(client.subscribe, client.getState);
  const pendingRemove = useSyncExternalStore(subscribePending, getPending);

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
    void withTimeout(readSession(), sessionReadTimeout).then(
      (stored) => {
        if (!cancelled) {
          setSession(stored);
        }
      },
      (caught: unknown) => {
        if (!cancelled) {
          setStartFailure(failureName(caught));
        }
      },
    );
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
    return client.start({ onSignedOut: handleSignedOut });
  }, [client, session]);

  const signedIn = session !== undefined && session !== null;

  useEffect(() => {
    if (!signedIn) {
      return;
    }
    return guardRoot(() => setExitHint((count) => count + 1));
  }, [signedIn]);

  useBackLayer(signedIn && settingsOpen, () => setSettingsOpen(false));
  useBackLayer(signedIn && activeTab === 'add', () => setActiveTab('cart'));

  function handleSignedOut(): void {
    setSession(null);
    setSettingsOpen(false);
    setSettingsError(null);
    setJoinLink(null);
  }

  async function chooseTheme(next: Theme): Promise<void> {
    setTheme(next);
    try {
      await saveTheme(next);
      setSettingsError(null);
    } catch (caught) {
      setSettingsError(errorText(caught));
    }
  }

  async function leaveDevice(): Promise<void> {
    const current = await readSession();
    if (current === null) {
      return;
    }
    try {
      await requestLeaveFamily(current.token);
    } catch (caught) {
      if (!(caught instanceof ApiError && caught.status === 401)) {
        throw caught;
      }
    }
    await client.signOut();
  }

  if (session === undefined && startFailure !== null) {
    return <StartFailure reason={startFailure} />;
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
      {exitHint === 0 ? null : (
        <Toast key={exitHint} message={strings.backAgainToExit} onDismiss={() => setExitHint(0)} />
      )}
      {pendingRemove === null ? null : (
        <Toast
          key={pendingRemove.id}
          message={strings.removeToast.replace('{name}', pendingRemove.name)}
          action={{ label: strings.removeUndo, onClick: undoRemove }}
          onDismiss={keepPendingRemove}
          durationMs={removeUndoWindowMs}
          positionClassName="bottom-44"
        />
      )}
      {settingsOpen ? (
        <SettingsPage
          theme={theme}
          themeError={settingsError}
          onTheme={chooseTheme}
          onClose={() => setSettingsOpen(false)}
          onLeave={leaveDevice}
          onSignOut={client.signOut}
        />
      ) : null}
    </div>
  );
}

/**
 * The store's 3-second timer ends the remove toast, and only تراجع may undo the
 * remove, so dismissing the toast must never commit anything.
 */
function keepPendingRemove(): void {}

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

function StartFailure({ reason }: { readonly reason: string }) {
  const [resetting, setResetting] = useState(false);

  async function reset(): Promise<void> {
    setResetting(true);
    try {
      await withTimeout(deleteLocalDatabase(), sessionReadTimeout);
    } finally {
      window.location.reload();
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#1c2a5e] p-6 text-[#f7f1e3]">
      <p className="text-xl font-bold">{strings.startFailed}</p>
      <p dir="ltr" className="text-sm opacity-70">
        {reason}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="min-h-12 w-full max-w-xs rounded-xl bg-[#f7f1e3] px-4 text-lg font-bold text-[#1c2a5e]"
      >
        {strings.startRetry}
      </button>
      <button
        type="button"
        disabled={resetting}
        onClick={() => void reset()}
        className="min-h-12 w-full max-w-xs rounded-xl border-2 border-[#f7f1e3] px-4 text-lg font-bold"
      >
        {strings.startReset}
      </button>
    </main>
  );
}
