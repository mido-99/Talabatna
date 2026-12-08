import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePushNotification } from '../shared/notifications';
import { handleNotificationClick, handlePush } from './swNotifications';

describe('service worker push handling', () => {
  it('keeps clientsClaim for the accept-and-reload flow', () => {
    expect(swSource()).toMatch(/^clientsClaim\(\);$/m);
  });

  it('a push event shows the notification title, body and url from the payload', async () => {
    const shown: { title: string; options: NotificationOptions }[] = [];
    const waits: Waits = [];

    handlePush(
      pushEvent(
        { json: () => ({ title: 'طلباتنا', body: 'أحمد: صنف جديد', url: '/cart' }) },
        waits,
      ),
      {
        showNotification: async (title, options) => {
          shown.push({ title, options });
        },
      },
    );

    await Promise.all(waits);
    expect(shown).toEqual([
      {
        title: 'طلباتنا',
        options: { body: 'أحمد: صنف جديد', lang: 'ar', dir: 'rtl', data: { url: '/cart' } },
      },
    ]);
  });

  it('a push event with an unreadable payload shows no notification', async () => {
    const shown: string[] = [];
    const waits: Waits = [];
    const badData = {
      json: () => {
        throw new SyntaxError('not json');
      },
    };

    handlePush(pushEvent(badData, waits), {
      showNotification: async (title) => {
        shown.push(title);
      },
    });

    await Promise.all(waits);
    expect(shown).toEqual([]);
  });

  it('a notification click closes it and focuses the open client on the notification url', async () => {
    const actions: string[] = [];
    const waits: Waits = [];

    handleNotificationClick(clickEvent('/cart', actions, waits), {
      matchAll: async () => [
        {
          navigate: async (url) => {
            actions.push(`navigate:${url}`);
            return null;
          },
          focus: async () => {
            actions.push('focus');
            return null;
          },
        },
      ],
      openWindow: async (url) => {
        actions.push(`open:${url}`);
        return null;
      },
    });

    await Promise.all(waits);
    expect(actions).toEqual(['close', 'navigate:/cart', 'focus']);
  });

  it('a notification click opens a window when no client is open', async () => {
    const actions: string[] = [];
    const waits: Waits = [];

    handleNotificationClick(clickEvent('/cart', actions, waits), {
      matchAll: async () => [],
      openWindow: async (url) => {
        actions.push(`open:${url}`);
        return null;
      },
    });

    await Promise.all(waits);
    expect(actions).toEqual(['close', 'open:/cart']);
  });

  it('parses a well-formed payload', () => {
    expect(parsePushNotification({ title: 'طلباتنا', body: 'أحمد: صنف جديد', url: '/' })).toEqual({
      title: 'طلباتنا',
      body: 'أحمد: صنف جديد',
      url: '/',
    });
  });

  it('ignores a malformed payload and keeps an external url out of the app', () => {
    expect(parsePushNotification(null)).toBeNull();
    expect(parsePushNotification({ title: 'طلباتنا' })).toBeNull();
    expect(parsePushNotification({ title: '', body: 'نص' })).toBeNull();
    expect(parsePushNotification({ title: 'طلباتنا', body: 'نص', url: '//evil.example' })).toEqual({
      title: 'طلباتنا',
      body: 'نص',
      url: '/',
    });
  });
});

type Waits = Promise<unknown>[];

function pushEvent(data: { json(): unknown } | null, waits: Waits) {
  return {
    data,
    waitUntil: (work: Promise<unknown>) => {
      waits.push(work);
    },
  };
}

function clickEvent(url: string, actions: string[], waits: Waits) {
  return {
    notification: {
      data: { url },
      close: () => {
        actions.push('close');
      },
    },
    waitUntil: (work: Promise<unknown>) => {
      waits.push(work);
    },
  };
}

function swSource(): string {
  return readFileSync(new URL('./sw.ts', import.meta.url), 'utf8');
}
