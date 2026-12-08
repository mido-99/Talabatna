import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { strings } from '../../shared/strings';
import { NotificationSwitch, notificationSwitchView } from './NotificationSetting';

function render(status: Parameters<typeof notificationSwitchView>[0], busy = false): string {
  return renderToString(
    <NotificationSwitch status={status} busy={busy} color="#1c2a5e" onToggle={() => undefined} />,
  );
}

describe('notification switch', () => {
  it('reflects the stored permission and subscription', () => {
    expect(render('on')).toContain('aria-checked="true"');
    expect(render('off')).toContain('aria-checked="false"');
    expect(render('off')).not.toContain('disabled');
    expect(notificationSwitchView('on').disabled).toBe(false);
  });

  it('explains why it is locked when blocked or unsupported', () => {
    expect(render('blocked')).toContain(strings.settingsNotificationsBlocked);
    expect(render('blocked')).toContain('disabled');
    expect(render('unsupported')).toContain(strings.settingsNotificationsUnsupported);
  });

  it('is locked while loading or busy, and drops the later hint', () => {
    expect(render(null)).toContain('disabled');
    expect(render('off', true)).toContain('disabled');
    expect(render('off')).not.toContain('هتشتغل في تحديث جاي');
  });
});
