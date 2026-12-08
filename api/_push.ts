import * as webpush from 'web-push';
import type { PushNotification } from '../shared/notifications.js';
import { strings } from '../shared/strings.js';
import { toArabicDigits } from '../shared/units.js';

export interface PushSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** The delivery boundary: tests inject a fake, production uses `web-push`. */
export type PushSender = (
  subscription: PushSubscription,
  payload: string,
) => Promise<{ status: number }>;

/**
 * Batch texts are gender-neutral because a Member's name does not reveal the
 * verb gender (أضافت / اشترى). Both templates live in shared/strings.ts so the
 * server and the app read one file.
 */
export function buildAddNotification(actorName: string, count: number): PushNotification {
  const template =
    count === 1 ? strings.pushAddOne : count === 2 ? strings.pushAddTwo : strings.pushAddMany;
  return {
    title: strings.appName,
    body: format(template, { name: actorName, count: toArabicDigits(count) }),
    url: '/',
  };
}

export function buildTripNotification(
  actorName: string,
  bought: number,
  total: number,
): PushNotification {
  return {
    title: strings.appName,
    body: format(strings.pushTripBody, {
      name: actorName,
      bought: toArabicDigits(bought),
      total: toArabicDigits(total),
    }),
    url: '/',
  };
}

function format(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) => values[key] ?? placeholder);
}

let vapidConfigured = false;

function configureVapid(): void {
  if (vapidConfigured) {
    return;
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (
    publicKey === undefined ||
    privateKey === undefined ||
    subject === undefined ||
    publicKey === '' ||
    privateKey === '' ||
    subject === ''
  ) {
    throw new Error('VAPID configuration is missing');
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
}

/**
 * Reads the VAPID environment on the first send, never at import, so tests and
 * a build without push credentials can load the module. Credentials, endpoints
 * and payload tokens are never logged.
 */
export const defaultPushSender: PushSender = async (subscription, payload) => {
  configureVapid();

  try {
    const sent = await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      payload,
    );
    return { status: sent.statusCode };
  } catch (error) {
    // web-push rejects on a non-2xx push-service response; the status is the
    // delivery result the flush handler classifies.
    if (error instanceof webpush.WebPushError) {
      return { status: error.statusCode };
    }
    throw error;
  }
};
