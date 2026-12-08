import { createFamily, joinFamily } from './api';
import { db, saveSession, type Session } from './db';

/** Writes the link in one settings transaction, so a crash cannot half-save it. */
async function rememberFamilyLink(secret: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: 'familyLinkSecret', value: secret });
  });
}

/** Creates the Family and keeps the link its creator will also join with. */
export async function createFamilyAndRememberLink(setupKey: string): Promise<string> {
  const { link } = await createFamily(setupKey);
  await rememberFamilyLink(link);
  return link;
}

/** Joins this phone and keeps the exact link it joined with in the same write. */
export async function joinFamilyAndRememberLink(name: string, link: string): Promise<Session> {
  const session = await joinFamily(name, link);
  await saveSession(session, link);
  return session;
}

/** Rotates the link and replaces the one saved on this phone. */
export async function regenerateAndRememberLink(
  token: string,
  regenerate: (token: string) => Promise<string>,
): Promise<string> {
  const secret = await regenerate(token);
  await rememberFamilyLink(secret);
  return secret;
}
