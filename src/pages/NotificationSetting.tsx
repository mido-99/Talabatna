import { useEffect, useState } from 'react';
import { strings } from '../../shared/strings';
import { disablePush, enablePush, pushStatus, type PushStatus } from '../push';
import { SettingsRow } from './SettingsRows';

/** What this phone's notification switch shows for one push status. */
export function notificationSwitchView(status: PushStatus | null): {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly hint: string | undefined;
} {
  switch (status) {
    case 'on':
      return { checked: true, disabled: false, hint: undefined };
    case 'off':
      return { checked: false, disabled: false, hint: undefined };
    case 'blocked':
      return { checked: false, disabled: true, hint: strings.settingsNotificationsBlocked };
    case 'unsupported':
      return { checked: false, disabled: true, hint: strings.settingsNotificationsUnsupported };
    case null:
      return { checked: false, disabled: true, hint: undefined };
  }
}

interface NotificationSwitchProps {
  readonly status: PushStatus | null;
  readonly busy: boolean;
  readonly color: string;
  readonly onToggle: () => void;
}

export function NotificationSwitch({ status, busy, color, onToggle }: NotificationSwitchProps) {
  const view = notificationSwitchView(status);
  const disabled = view.disabled || busy;
  return (
    <SettingsRow
      icon="🔔"
      label={strings.settingsNotifications}
      color={color}
      hint={view.hint}
      control={
        <button
          type="button"
          role="switch"
          aria-checked={view.checked}
          aria-label={strings.settingsNotifications}
          disabled={disabled}
          onClick={onToggle}
          className={`relative h-12 w-20 shrink-0 rounded-full transition-colors ${
            view.checked ? 'bg-[#1c2a5e] dark:bg-[#e8a317]' : 'bg-[#1c2a5e]/20 dark:bg-white/20'
          } ${disabled ? 'opacity-60' : ''}`}
        >
          <span
            className={`absolute top-2 h-8 w-8 rounded-full bg-white transition-all ${
              view.checked ? 'end-2' : 'start-2'
            }`}
          />
        </button>
      }
    />
  );
}

/** The per-phone notification switch: permission and subscription decide its state. */
export function NotificationSetting({ color }: { readonly color: string }) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void pushStatus().then((next) => {
      if (!cancelled) {
        setStatus(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(): Promise<void> {
    setBusy(true);
    await (status === 'on' ? disablePush() : enablePush());
    setStatus(await pushStatus());
    setBusy(false);
  }

  return (
    <NotificationSwitch status={status} busy={busy} color={color} onToggle={() => void toggle()} />
  );
}
