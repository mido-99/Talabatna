/**
 * The payload a push message carries from the server to the service worker.
 * The server builds it in `api/_push.ts`; the worker parses it defensively
 * because the browser hands it back as untrusted data.
 */
export interface PushNotification {
  readonly title: string;
  readonly body: string;
  /** App-relative path opened when the notification is tapped. */
  readonly url: string;
}

export function parsePushNotification(raw: unknown): PushNotification | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const title = record.title;
  const body = record.body;
  if (
    typeof title !== 'string' ||
    title.trim() === '' ||
    typeof body !== 'string' ||
    body.trim() === ''
  ) {
    return null;
  }

  return { title, body, url: safeUrl(record.url) };
}

function safeUrl(value: unknown): string {
  // A single leading slash keeps the tap inside the app; a protocol-relative
  // `//host` value would leave the origin.
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
    ? value
    : '/';
}
