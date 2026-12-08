import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePushNotification } from '../shared/notifications';

describe('service worker push handling', () => {
  it('keeps clientsClaim for the accept-and-reload flow', () => {
    expect(swSource()).toMatch(/^clientsClaim\(\);$/m);
  });

  it('registers the push and notificationclick handlers', () => {
    const source = swSource();
    expect(source).toContain("addEventListener('push'");
    expect(source).toContain("addEventListener('notificationclick'");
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

function swSource(): string {
  return readFileSync(new URL('./sw.ts', import.meta.url), 'utf8');
}
