import { useSyncExternalStore } from 'react';
import { strings } from '../shared/strings';
import type { SyncClient } from './sync';

interface OfflineBadgeProps {
  readonly client: SyncClient;
}

export function OfflineBadge({ client }: OfflineBadgeProps) {
  const state = useSyncExternalStore(client.subscribe, client.getState);

  if (!state.offline) {
    return null;
  }

  return (
    <p
      role="status"
      className="pointer-events-none fixed inset-x-4 top-3 z-30 rounded-full bg-[#b3261e] px-4 py-2 text-center text-sm font-bold text-[#f7f1e3] shadow-lg"
    >
      {strings.offline}
    </p>
  );
}
