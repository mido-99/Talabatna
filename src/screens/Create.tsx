import { type FormEvent, useState } from 'react';
import { strings } from '../../shared/strings';
import { errorText, maxMemberNameLength } from '../api';
import type { Session } from '../db';
import { buildFamilyLink } from '../familyLink';
import { createFamilyAndRememberLink, joinFamilyAndRememberLink } from '../familyLinkStorage';

interface CreateScreenProps {
  readonly onJoined: (session: Session) => void;
}

/** The create step: make the Family and keep the link the screen shows next. */
export async function submitCreateFamily(setupKey: string): Promise<string> {
  return createFamilyAndRememberLink(setupKey);
}

/** The creator's join step: join and keep the same link. */
export async function submitCreatorJoin(name: string, link: string): Promise<Session> {
  return joinFamilyAndRememberLink(name, link);
}

export function CreateScreen({ onJoined }: CreateScreenProps) {
  const [setupKey, setSetupKey] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdLink, setCreatedLink] = useState<string | null>(null);

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const link = await submitCreateFamily(setupKey);
      setCreatedLink(link);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(): Promise<void> {
    if (createdLink === null) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session = await submitCreatorJoin(name, createdLink);
      onJoined(session);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f7f1e3] p-6 text-[#1c2a5e] dark:bg-[#101733] dark:text-[#f7f1e3]">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-3xl font-black">
          {createdLink === null ? strings.createFamily : strings.familyCreated}
        </h1>

        {createdLink === null ? (
          <form onSubmit={handleCreate} className="space-y-4">
            <label className="block space-y-1 text-base font-bold">
              <span>{strings.setupKey}</span>
              <input
                type="password"
                autoComplete="off"
                required
                value={setupKey}
                onChange={(event) => setSetupKey(event.target.value)}
                className="w-full rounded-xl border-2 border-[#1c2a5e]/20 bg-white px-4 py-3 text-lg font-normal dark:bg-[#16204a]"
              />
            </label>
            <label className="block space-y-1 text-base font-bold">
              <span>{strings.yourName}</span>
              <input
                type="text"
                autoComplete="name"
                required
                maxLength={maxMemberNameLength}
                value={name}
                placeholder={strings.namePlaceholder}
                onChange={(event) => setName(event.target.value)}
                className="w-full rounded-xl border-2 border-[#1c2a5e]/20 bg-white px-4 py-3 text-lg font-normal dark:bg-[#16204a]"
              />
            </label>
            {error !== null ? (
              <p role="alert" className="text-base font-bold text-[#b3261e] dark:text-[#f2a19b]">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || setupKey.trim() === '' || name.trim() === ''}
              className="w-full rounded-xl bg-[#b3261e] px-4 py-3 text-lg font-bold text-[#f7f1e3] disabled:opacity-50"
            >
              {strings.createAction}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-base font-bold">{strings.familyLink}</p>
            <input
              readOnly
              value={buildFamilyLink(createdLink)}
              aria-label={strings.familyLink}
              className="w-full rounded-xl border-2 border-[#1c2a5e]/20 bg-white px-4 py-3 text-base dark:bg-[#16204a]"
            />
            {error !== null ? (
              <p role="alert" className="text-base font-bold text-[#b3261e] dark:text-[#f2a19b]">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={handleJoin}
              disabled={busy}
              className="w-full rounded-xl bg-[#1c2a5e] px-4 py-3 text-lg font-bold text-[#f7f1e3] disabled:opacity-50"
            >
              {strings.continueAction}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
