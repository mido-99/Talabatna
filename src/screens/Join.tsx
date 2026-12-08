import { type FormEvent, useState } from 'react';
import { strings } from '../../shared/strings';
import { errorText, maxMemberNameLength } from '../api';
import type { Session } from '../db';
import { removeFamilyLinkFromUrl } from '../familyLink';
import { joinFamilyAndRememberLink } from '../familyLinkStorage';

interface JoinScreenProps {
  readonly link: string;
  readonly onJoined: (session: Session) => void;
}

/** The join step: join and keep the link this phone opened. */
export async function submitJoinFamily(name: string, link: string): Promise<Session> {
  return joinFamilyAndRememberLink(name, link);
}

export function JoinScreen({ link, onJoined }: JoinScreenProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await submitJoinFamily(name, link);
      removeFamilyLinkFromUrl();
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
        <h1 className="text-3xl font-black">{strings.joinFamily}</h1>
        <form onSubmit={handleSubmit} className="space-y-4">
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
            disabled={busy || name.trim() === ''}
            className="w-full rounded-xl bg-[#1c2a5e] px-4 py-3 text-lg font-bold text-[#f7f1e3] disabled:opacity-50"
          >
            {strings.joinAction}
          </button>
        </form>
      </div>
    </main>
  );
}
