import { useEffect, useMemo, useRef, useState } from 'react';
import { strings } from '../../shared/strings';
import {
  ApiError,
  errorText,
  fetchMembers,
  maxMemberNameLength,
  regenerateFamilyLink,
  removeMember,
  renameMember,
} from '../api';
import { diamondBandClass } from '../band';
import { buildCatalogView } from '../catalogView';
import { trapTab } from '../components/focusTrap';
import {
  db,
  getSetting,
  notifyLocalData,
  readSession,
  writeMembers,
  writeSetting,
  type CartSort,
  type CatalogRow,
  type MemberRow,
  type Session,
  type SwipeMapping,
  type Theme,
} from '../db';
import { buildFamilyLink } from '../familyLink';
import { submitCatalogOp } from '../sync';
import { useLiveData } from '../useLiveData';
import { CatalogManager } from './SettingsCatalog';
import { ChoiceGroup, MembersList, SettingsRow, SettingsSection } from './SettingsRows';
import { canLeaveFamily, canRemoveMember, cleanMemberName } from './settingsRules';

const themeChoices: readonly { readonly id: Theme; readonly label: string }[] = [
  { id: 'system', label: strings.themeSystem },
  { id: 'light', label: strings.themeLight },
  { id: 'dark', label: strings.themeDark },
];

const swipeChoices: readonly { readonly id: SwipeMapping; readonly label: string }[] = [
  { id: 'default', label: strings.settingsSwipeDefault },
  { id: 'flipped', label: strings.settingsSwipeFlipped },
];

const sortChoices: readonly { readonly id: CartSort; readonly label: string }[] = [
  { id: 'category', label: strings.sortCategory },
  { id: 'lastAdded', label: strings.sortLastAdded },
  { id: 'firstAdded', label: strings.sortFirstAdded },
  { id: 'az', label: strings.sortAz },
];

const phoneColor = '#1c2a5e';
const cartColor = '#b3261e';
const familyColor = '#1f7a4d';
const catalogColor = '#2f6fd6';

interface SettingsData {
  readonly ready: boolean;
  readonly session: Session | null;
  readonly swipe: SwipeMapping;
  readonly sort: CartSort;
  readonly members: readonly MemberRow[];
  readonly catalogRows: readonly CatalogRow[];
}

const emptySettingsData: SettingsData = {
  ready: false,
  session: null,
  swipe: 'default',
  sort: 'category',
  members: [],
  catalogRows: [],
};

async function readSettingsData(): Promise<SettingsData> {
  const [session, swipe, sort, members, catalogRows] = await Promise.all([
    readSession(),
    getSetting('swipeMapping'),
    getSetting('cartSort'),
    db.members.toArray(),
    db.catalogOverrides.toArray(),
  ]);

  return {
    ready: true,
    session,
    swipe: swipe ?? 'default',
    sort: sort ?? 'category',
    members,
    catalogRows,
  };
}

export interface SettingsPageProps {
  readonly theme: Theme;
  readonly themeError: string | null;
  readonly onTheme: (theme: Theme) => void;
  readonly onClose: () => void;
  readonly onLeave: () => Promise<void>;
  readonly onSignOut: () => Promise<void>;
}

export function SettingsPage({
  theme,
  themeError,
  onTheme,
  onClose,
  onLeave,
  onSignOut,
}: SettingsPageProps) {
  const data = useLiveData(readSettingsData, emptySettingsData);
  const view = useMemo(() => buildCatalogView(data.catalogRows), [data.catalogRows]);
  const members = useMemo(
    () => [...data.members].sort((first, second) => first.name.localeCompare(second.name, 'ar')),
    [data.members],
  );

  const [settingError, setSettingError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameStatus, setNameStatus] = useState<string | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [confirmingMemberId, setConfirmingMemberId] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [confirmingLink, setConfirmingLink] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkSecret, setLinkSecret] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkStatus, setLinkStatus] = useState<string | null>(null);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const linkShowRef = useRef<HTMLButtonElement>(null);
  const leaveButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const confirmingMemberIdRef = useRef<string | null>(null);
  confirmingMemberIdRef.current = confirmingMemberId;
  const confirmingLinkRef = useRef(false);
  confirmingLinkRef.current = confirmingLink;
  const confirmingLeaveRef = useRef(false);
  confirmingLeaveRef.current = confirmingLeave;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();

    function handleKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        if (confirmingLeaveRef.current) {
          cancelLeaveConfirm();
        } else if (confirmingLinkRef.current) {
          cancelLinkConfirm();
        } else if (confirmingMemberIdRef.current !== null) {
          setConfirmingMemberId(null);
        } else {
          onCloseRef.current();
        }
        return;
      }
      if (event.key === 'Tab' && panelRef.current !== null) {
        trapTab(event, panelRef.current);
      }
    }

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (previous !== null && previous.isConnected) {
        previous.focus();
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const session = await readSession();
      if (session === null) {
        return;
      }
      try {
        const refreshed = await fetchMembers(session.token);
        if (cancelled) {
          return;
        }
        let applied = false;
        await db.transaction('rw', [db.members, db.settings], async () => {
          if ((await getSetting('token')) !== session.token) {
            return;
          }
          await writeMembers(refreshed);
          applied = true;
        });
        if (applied) {
          notifyLocalData();
        }
      } catch (caught) {
        if (!cancelled && caught instanceof ApiError && caught.status === 401) {
          void onSignOut();
          return;
        }
        // Offline: the local Members table stays usable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onSignOut]);

  async function handleUnauthorized(caught: unknown): Promise<boolean> {
    if (caught instanceof ApiError && caught.status === 401) {
      await onSignOut();
      return true;
    }
    return false;
  }

  function runSetting(action: () => Promise<void>): void {
    void (async () => {
      try {
        await action();
        setSettingError(null);
      } catch (caught) {
        setSettingError(errorText(caught));
      }
    })();
  }

  function changeSwipe(mapping: SwipeMapping): void {
    runSetting(() => writeSetting('swipeMapping', mapping));
  }

  function changeSort(sort: CartSort): void {
    runSetting(() => writeSetting('cartSort', sort));
  }

  function startNameEdit(): void {
    setNameDraft(data.session?.memberName ?? '');
    setNameError(null);
    setNameStatus(null);
    setEditingName(true);
  }

  async function saveName(): Promise<void> {
    const session = data.session;
    if (session === null) {
      return;
    }
    const name = cleanMemberName(nameDraft);
    if (name === null) {
      setNameError(strings.settingsNameInvalid);
      return;
    }

    setNameBusy(true);
    setNameError(null);
    try {
      await renameMember(session.token, name);
      let written = false;
      await db.transaction('rw', [db.settings, db.members], async () => {
        if ((await getSetting('token')) !== session.token) {
          return;
        }
        await db.settings.put({ key: 'memberName', value: name });
        await db.members.put({ id: session.memberId, name });
        written = true;
      });
      if (!written) {
        return;
      }
      notifyLocalData();
      setEditingName(false);
      setNameStatus(strings.settingsNameSaved);
    } catch (caught) {
      if (await handleUnauthorized(caught)) {
        return;
      }
      setNameError(errorText(caught));
    } finally {
      setNameBusy(false);
    }
  }

  async function confirmRemove(id: string): Promise<void> {
    const session = data.session;
    if (session === null) {
      return;
    }
    if (!canRemoveMember(data.members.length)) {
      setMembersError(strings.settingsLastMember);
      setConfirmingMemberId(null);
      return;
    }

    setBusyMemberId(id);
    setMembersError(null);
    try {
      await removeMember(session.token, id);
      let removed = false;
      await db.transaction('rw', [db.members, db.settings], async () => {
        if ((await getSetting('token')) !== session.token) {
          return;
        }
        await db.members.delete(id);
        removed = true;
      });
      if (!removed) {
        return;
      }
      notifyLocalData();
      setConfirmingMemberId(null);
    } catch (caught) {
      if (await handleUnauthorized(caught)) {
        return;
      }
      setMembersError(errorText(caught));
    } finally {
      setBusyMemberId(null);
    }
  }

  async function confirmShowLink(): Promise<void> {
    const session = data.session;
    if (session === null) {
      return;
    }

    setLinkBusy(true);
    setLinkError(null);
    try {
      const secret = await regenerateFamilyLink(session.token);
      setLinkSecret(secret);
      setConfirmingLink(false);
      setLinkStatus(null);
    } catch (caught) {
      if (await handleUnauthorized(caught)) {
        return;
      }
      setLinkError(errorText(caught));
    } finally {
      setLinkBusy(false);
    }
  }

  function cancelLinkConfirm(): void {
    setConfirmingLink(false);
    requestAnimationFrame(() => linkShowRef.current?.focus());
  }

  function cancelLeaveConfirm(): void {
    setConfirmingLeave(false);
    requestAnimationFrame(() => leaveButtonRef.current?.focus());
  }

  const linkUrl = linkSecret === null ? null : buildFamilyLink(linkSecret);

  async function shareLink(): Promise<void> {
    if (linkUrl === null) {
      return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: strings.familyLink, url: linkUrl });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          return;
        }
      }
    }

    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard !== undefined) {
      try {
        await clipboard.writeText(linkUrl);
        setLinkStatus(strings.settingsLinkCopied);
        return;
      } catch {
        // Fall through to the selectable input.
      }
    }
    linkInputRef.current?.select();
    setLinkStatus(strings.settingsLinkSelect);
  }

  async function confirmLeave(): Promise<void> {
    if (!canLeaveFamily(data.members.length)) {
      setLeaveError(strings.settingsLastMember);
      setConfirmingLeave(false);
      return;
    }

    setLeaveBusy(true);
    setLeaveError(null);
    try {
      await onLeave();
    } catch (caught) {
      setLeaveError(errorText(caught));
      setLeaveBusy(false);
    }
  }

  const lastMember = data.ready && data.members.length === 1;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={strings.settings}
      className="fixed inset-0 z-40 flex flex-col bg-[#f7f1e3] text-[#1c2a5e] dark:bg-[#101733] dark:text-[#f7f1e3]"
    >
      <header className="shrink-0 bg-[#1c2a5e] px-4 pb-4 pt-4 text-[#f7f1e3]">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-black">{strings.settings}</h1>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-full bg-white/10 px-4 text-base font-bold active:bg-white/20"
          >
            {strings.close}
          </button>
        </div>
        <div aria-hidden="true" className={`mt-3 h-2 rounded-full ${diamondBandClass}`} />
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-5">
        {!data.ready ? (
          <p className="flex min-h-40 items-center justify-center text-lg font-bold opacity-60">
            {strings.loading}
          </p>
        ) : (
          <div className="mx-auto flex w-full max-w-md flex-col gap-6 pb-10">
            <SettingsSection title={strings.settingsPhoneSection} icon="📱" color={phoneColor}>
              <SettingsRow icon="🎨" label={strings.theme} color={phoneColor}>
                <ChoiceGroup
                  label={strings.theme}
                  choices={themeChoices}
                  value={theme}
                  onChange={onTheme}
                />
              </SettingsRow>
              {themeError === null ? null : (
                <p role="alert" className="text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]">
                  {themeError}
                </p>
              )}

              <SettingsRow
                icon="🔔"
                label={strings.settingsNotifications}
                color={phoneColor}
                hint={strings.settingsNotificationsLater}
                control={
                  <button
                    type="button"
                    role="switch"
                    aria-checked={false}
                    aria-label={strings.settingsNotifications}
                    disabled
                    className="relative h-12 w-20 shrink-0 rounded-full bg-[#1c2a5e]/20 opacity-60 dark:bg-white/20"
                  >
                    <span className="absolute top-2 start-2 h-8 w-8 rounded-full bg-white" />
                  </button>
                }
              />

              <SettingsRow
                icon="👤"
                label={strings.settingsName}
                color={phoneColor}
                hint={editingName ? strings.settingsNameHint : data.session?.memberName}
                control={
                  editingName ? undefined : (
                    <button
                      type="button"
                      onClick={startNameEdit}
                      className="min-h-12 shrink-0 rounded-xl border-2 border-[#1c2a5e] px-4 text-base font-bold dark:border-[#f7f1e3]"
                    >
                      {strings.settingsEdit}
                    </button>
                  )
                }
              >
                {editingName ? (
                  <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-1 text-sm font-bold">
                      <span>{strings.settingsName}</span>
                      <input
                        value={nameDraft}
                        maxLength={maxMemberNameLength}
                        autoComplete="name"
                        onChange={(event) => setNameDraft(event.target.value)}
                        className="min-h-12 w-full rounded-xl border-2 border-[#1c2a5e]/25 bg-white px-3 text-lg dark:bg-[#101733]"
                      />
                    </label>
                    {nameError === null ? null : (
                      <p
                        role="alert"
                        className="text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]"
                      >
                        {nameError}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingName(false);
                          setNameError(null);
                        }}
                        className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#101733]"
                      >
                        {strings.settingsCancel}
                      </button>
                      <button
                        type="button"
                        disabled={nameBusy}
                        onClick={() => void saveName()}
                        className="min-h-12 rounded-xl bg-[#b3261e] px-4 text-base font-bold text-[#f7f1e3] disabled:opacity-50"
                      >
                        {strings.settingsSave}
                      </button>
                    </div>
                  </div>
                ) : null}
              </SettingsRow>
              {nameStatus === null ? null : (
                <p role="status" className="text-sm font-bold text-[#1f7a4d] dark:text-[#7dd3a8]">
                  {nameStatus}
                </p>
              )}
            </SettingsSection>

            <SettingsSection title={strings.settingsCartSection} icon="🧺" color={cartColor}>
              <SettingsRow
                icon="↔️"
                label={strings.settingsSwipe}
                color={cartColor}
                hint={
                  data.swipe === 'default'
                    ? strings.settingsSwipeHintDefault
                    : strings.settingsSwipeHintFlipped
                }
              >
                <ChoiceGroup
                  label={strings.settingsSwipe}
                  choices={swipeChoices}
                  value={data.swipe}
                  onChange={changeSwipe}
                />
              </SettingsRow>
              <SettingsRow icon="↕️" label={strings.settingsSort} color={cartColor}>
                <ChoiceGroup
                  label={strings.settingsSort}
                  choices={sortChoices}
                  value={data.sort}
                  onChange={changeSort}
                />
              </SettingsRow>
              {settingError === null ? null : (
                <p role="alert" className="text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]">
                  {settingError}
                </p>
              )}
            </SettingsSection>

            <SettingsSection title={strings.settingsFamilySection} icon="👨‍👩‍👧‍👦" color={familyColor}>
              <SettingsRow icon="👥" label={strings.settingsMembers} color={familyColor}>
                <MembersList
                  members={members}
                  selfId={data.session?.memberId ?? null}
                  confirmingId={confirmingMemberId}
                  busyId={busyMemberId}
                  onAskRemove={(id) => {
                    setMembersError(null);
                    setConfirmingMemberId(id);
                  }}
                  onCancelRemove={() => setConfirmingMemberId(null)}
                  onConfirmRemove={(id) => void confirmRemove(id)}
                />
                {membersError === null ? null : (
                  <p
                    role="alert"
                    className="mt-2 text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]"
                  >
                    {membersError}
                  </p>
                )}
              </SettingsRow>

              <SettingsRow
                icon="🔗"
                label={strings.settingsLink}
                color={familyColor}
                hint={linkSecret === null ? strings.settingsLinkHint : undefined}
              >
                {linkSecret === null ? (
                  confirmingLink ? (
                    <LinkConfirm
                      busy={linkBusy}
                      onCancel={cancelLinkConfirm}
                      onConfirm={() => void confirmShowLink()}
                    />
                  ) : (
                    <button
                      ref={linkShowRef}
                      type="button"
                      onClick={() => {
                        setLinkError(null);
                        setConfirmingLink(true);
                      }}
                      className="min-h-12 w-full rounded-xl border-2 border-[#1f7a4d] px-4 text-base font-bold text-[#1f7a4d] dark:border-[#7dd3a8] dark:text-[#7dd3a8]"
                    >
                      {strings.settingsLinkShow}
                    </button>
                  )
                ) : (
                  <div className="flex flex-col gap-2">
                    <input
                      ref={linkInputRef}
                      readOnly
                      dir="ltr"
                      value={linkUrl ?? ''}
                      aria-label={strings.familyLink}
                      onFocus={(event) => event.currentTarget.select()}
                      className="min-h-12 w-full rounded-xl border-2 border-[#1f7a4d]/40 bg-white px-3 text-sm font-semibold dark:bg-[#101733]"
                    />
                    <button
                      type="button"
                      onClick={() => void shareLink()}
                      className="min-h-12 w-full rounded-xl bg-[#1f7a4d] px-4 text-base font-black text-[#f7f1e3]"
                    >
                      {strings.settingsLinkShare}
                    </button>
                    {linkStatus === null ? null : (
                      <p role="status" className="text-sm font-bold">
                        {linkStatus}
                      </p>
                    )}
                    {confirmingLink ? (
                      <LinkConfirm
                        busy={linkBusy}
                        onCancel={cancelLinkConfirm}
                        onConfirm={() => void confirmShowLink()}
                      />
                    ) : (
                      <button
                        ref={linkShowRef}
                        type="button"
                        onClick={() => {
                          setLinkStatus(null);
                          setLinkError(null);
                          setConfirmingLink(true);
                        }}
                        className="min-h-12 w-full rounded-xl border-2 border-[#1f7a4d] px-4 text-base font-bold text-[#1f7a4d] dark:border-[#7dd3a8] dark:text-[#7dd3a8]"
                      >
                        {strings.settingsLinkShow}
                      </button>
                    )}
                  </div>
                )}
                {linkError === null ? null : (
                  <p role="alert" className="text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]">
                    {linkError}
                  </p>
                )}
              </SettingsRow>

              <SettingsRow icon="🚪" label={strings.settingsLeave} color={cartColor}>
                {confirmingLeave ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm font-bold">{strings.settingsLeaveWarning}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        autoFocus
                        onClick={cancelLeaveConfirm}
                        className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#101733]"
                      >
                        {strings.settingsLeaveCancel}
                      </button>
                      <button
                        type="button"
                        disabled={leaveBusy}
                        onClick={() => void confirmLeave()}
                        className="min-h-12 rounded-xl bg-[#b3261e] px-4 text-base font-bold text-[#f7f1e3] disabled:opacity-50"
                      >
                        {strings.settingsLeaveConfirm}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    ref={leaveButtonRef}
                    type="button"
                    disabled={lastMember}
                    onClick={() => {
                      setLeaveError(null);
                      setConfirmingLeave(true);
                    }}
                    className="min-h-12 w-full rounded-xl border-2 border-[#b3261e] px-4 text-base font-bold text-[#b3261e] disabled:opacity-50 dark:border-[#f2a19b] dark:text-[#f2a19b]"
                  >
                    {strings.settingsLeave}
                  </button>
                )}
                {lastMember ? (
                  <p role="status" className="mt-2 text-sm font-bold">
                    {strings.settingsLastMember}
                  </p>
                ) : null}
                {leaveError === null ? null : (
                  <p
                    role="alert"
                    className="mt-2 text-sm font-bold text-[#b3261e] dark:text-[#f2a19b]"
                  >
                    {leaveError}
                  </p>
                )}
              </SettingsRow>
            </SettingsSection>

            <SettingsSection title={strings.settingsCatalogSection} icon="🗂️" color={catalogColor}>
              <CatalogManager view={view} onOp={submitCatalogOp} />
            </SettingsSection>
          </div>
        )}
      </div>
    </div>
  );
}

interface LinkConfirmProps {
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

function LinkConfirm({ busy, onCancel, onConfirm }: LinkConfirmProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold">{strings.settingsLinkWarning}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="min-h-12 rounded-xl bg-white px-4 text-base font-bold dark:bg-[#101733]"
        >
          {strings.settingsLinkCancel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="min-h-12 rounded-xl bg-[#b3261e] px-4 text-base font-bold text-[#f7f1e3] disabled:opacity-50"
        >
          {strings.settingsLinkConfirm}
        </button>
      </div>
    </div>
  );
}
