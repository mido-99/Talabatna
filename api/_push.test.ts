import { describe, expect, it } from 'vitest';
import { strings } from '../shared/strings';
import { buildAddNotification, buildTripNotification } from './_push';

describe('push notification builders', () => {
  it('uses Arabic-Indic digits and the plural for three adds', () => {
    expect(buildAddNotification('أحمد', 3).body).toBe('أحمد: ٣ أصناف جديدة');
  });

  it('uses the singular and dual forms for one and two adds', () => {
    expect(buildAddNotification('سارة', 1).body).toBe('سارة: صنف جديد');
    expect(buildAddNotification('سارة', 2).body).toBe('سارة: صنفين جداد');
  });

  it('builds trip counts from the frozen numbers', () => {
    expect(buildTripNotification('بابا', 8, 10).body).toBe('بابا: تم شراء ٨ من ١٠');
  });

  it('uses the app name as the title and keeps the name intact', () => {
    const notification = buildAddNotification('{count}', 1);

    expect(notification.title).toBe(strings.appName);
    expect(notification.url).toBe('/');
    expect(notification.body).toBe('{count}: صنف جديد');
  });
});
